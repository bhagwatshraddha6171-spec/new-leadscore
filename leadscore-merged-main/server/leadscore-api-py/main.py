# server/leadscore-api-py/main.py
import os
import json
import random
import string
import traceback
from datetime import datetime, timedelta
from typing import Optional, Dict
# import uuid
# from db import insert_lead as sql_insert_lead
import pymysql
from sqlalchemy import create_engine, text
from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr
from passlib.hash import bcrypt
import smtplib
from email.message import EmailMessage
from dotenv import load_dotenv
from google.cloud.sql.connector import Connector, IPTypes

load_dotenv()  # loads server/.env

# Where users are persisted
API_USERS_FILE = os.path.join(os.path.dirname(__file__), "users.json")

# pending verifications: email -> { code, expires_at, payload }
PENDING: Dict[str, Dict] = {}

# SMTP config (from server/.env) — set these in your .env file
SMTP_HOST = os.getenv("SMTP_HOST", "smtp-relay.brevo.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "")
FROM_EMAIL = os.getenv("FROM_EMAIL", SMTP_USER or "no-reply@leadscore.local")

app = FastAPI(title="LeadScore Lite API - Auth")

# DEV: allow all origins for ease of local testing; tighten in production

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://new-leadscore-68138027697.us-central1.run.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# app.add_middleware(
#   CORSMiddleware,
#     allow_origins=["*"],
#     allow_credentials=True,
#     allow_methods=["*"],
#     allow_headers=["*"],
# )



DB_USER  = os.getenv("DB_USER", "leaduser")
DB_PASS  = os.getenv("DB_PASS", "Leadscore123")
DB_NAME  = os.getenv("DB_NAME", "leadscore")
INSTANCE = os.getenv("INSTANCE_CONNECTION_NAME", "terraform-project-472706:us-central1:leadscore-sql-from-tf")  # "project:region:instance"
REGION   = os.getenv("REGION", "us-central1")     # just informational
#DB_SOCKET_DIR = os.getenv("DB_SOCKET_DIR", "/cloudsql")  # for Unix socket

connector = Connector()

# ---------- helper functions ----------

import os
from sqlalchemy import create_engine

# Get DB credentials from environment variables
db_user = os.getenv("DB_USER")
db_pass = os.getenv("DB_PASSWORD")
db_name = os.getenv("DB_NAME")
db_host = os.getenv("DB_HOST")  # This can be socket path or IP address

# ✅ Option 1: If connecting via Public IP
SQLALCHEMY_DATABASE_URL = f"mysql+pymysql://{leaduser}:{Leadscore123}@{terraform-project-472706:us-central1:leadscore-sql-from-tf}/{leadscore}"
engine = create_engine(SQLALCHEMY_DATABASE_URL, pool_pre_ping=True, pool_recycle=1800)

# ✅ Option 2: If connecting via Cloud SQL Unix Socket (more secure)
# SQLALCHEMY_DATABASE_URL = f"mysql+pymysql://{db_user}:{db_pass}@/{db_name}?unix_socket=/cloudsql/YOUR_INSTANCE_CONNECTION_NAME"

# Create engine
# engine = create_engine(
#     SQLALCHEMY_DATABASE_URL,
#     pool_pre_ping=True,
#     pool_recycle=1800,
# )


# def getconn():
#     # Private IP or Public IP are handled by the connector; default uses public with IAM.
#     # If you attached the instance via --add-cloudsql-instances and use Unix socket:
#     #   host = f"{DB_SOCKET_DIR}/{INSTANCE}"
#     # but with connector we pass only INSTANCE and driver params.
#     conn = connector.connect(
#         INSTANCE,
#         "pymysql",
#         user=DB_USER,
#         password=DB_PASS,
#         db=DB_NAME,
#         ip_type=IPTypes.PUBLIC  # or IPTypes.PRIVATE if using private IP + VPC connector
#     )
#     return conn

# engine = create_engine(
#     "mysql+pymysql://",
#     creator=getconn,
#     pool_pre_ping=True,
#     pool_recycle=1800,
# )

def load_users():
    if not os.path.exists(API_USERS_FILE):
        return []
    with open(API_USERS_FILE, "r", encoding="utf-8") as f:
        try:
            return json.load(f)
        except:
            return []

def save_users(users):
    with open(API_USERS_FILE, "w", encoding="utf-8") as f:
        json.dump(users, f, indent=2)

def find_user_by_email(email: str):
    users = load_users()
    for u in users:
        if u.get("email", "").lower() == email.lower():
            return u
    return None

def _smtp_send_message(msg: EmailMessage):
    """
    Low-level SMTP send. Uses STARTTLS on typical ports (587).
    Raises exception on failure.
    """
    # Connect to SMTP server
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as smtp:
        smtp.ehlo()
        # Use STARTTLS for secure connection if port indicates it
        try:
            if SMTP_PORT in (587, 25):
                smtp.starttls()
                smtp.ehlo()
        except Exception:
            # Some relay servers may not require STARTTLS; proceed if it fails
            pass

        # If credentials provided, login
        if SMTP_USER and SMTP_PASS:
            smtp.login(SMTP_USER, SMTP_PASS)

        smtp.send_message(msg)

def send_email_sync(to_email: str, subject: str, body: str):
    """
    Attempt to send the email via SMTP (Brevo). Raises exception on failure.
    """
    print(f"[email] Attempting to send to {to_email} via {SMTP_HOST}:{SMTP_PORT} (user set: {bool(SMTP_USER)})")
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = FROM_EMAIL or "no-reply@leadscore.local"
    msg["To"] = to_email
    # set both plain text and a simple HTML alternative for readability
    msg.set_content(body, subtype="plain")

    # try sending
    _smtp_send_message(msg)
    print("[email] Mail sent successfully")

def send_verification_email_background(background: BackgroundTasks, to_email: str, code: str):
    """
    Send verification code in background using Brevo SMTP.
    If sending fails, log the error and print the code to console (fallback).
    """
    body = (
        f"Hello,\n\n"
        f"Your LeadScore verification code is: {code}\n\n"
        f"If you did not request this, please ignore.\n\n"
        f"— LeadScore Team"
    )

    def _send_task():
        try:
            send_email_sync(to_email, "Your LeadScore verification code", body)
            print(f"[email] Verification email scheduled/sent to {to_email}")
        except Exception as exc:
            print("[email][error] Failed to send verification email (Brevo SMTP):")
            traceback.print_exc()
            # fallback: print the code to server console for dev/testing
            print(f"[email][fallback] Verification code for {to_email}: {code}")

    background.add_task(_send_task)

def generate_code(length=6):
    # numeric code (6 digits)
    return "".join(random.choice(string.digits) for _ in range(length))

# ---------- request models ----------

class SignupIn(BaseModel):
    name: str
    phone: Optional[str] = ""
    userType: Optional[str] = "Internal"
    email: EmailStr
    password: str

class VerifyIn(BaseModel):
    email: EmailStr
    code: str

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class LeadIn(BaseModel):
    name: str
    email: str

# ---------- auth endpoints ----------

@app.post("/auth/signup")
async def signup(payload: SignupIn, background: BackgroundTasks):
    # Do not register if user exists
    if find_user_by_email(payload.email):
        raise HTTPException(status_code=400, detail="Email already registered")

    # create pending record with expiry (10 minutes)
    code = generate_code(6)
    expires_at = datetime.utcnow() + timedelta(minutes=10)
    PENDING[payload.email.lower()] = {
        "code": code,
        "expires_at": expires_at.isoformat(),
        "payload": payload.dict()
    }

    # Attempt to send the email in background; fallback will print code if sending fails
    send_verification_email_background(background, payload.email, code)

    # Return OK (we don't reveal the code in the response)
    return {"ok": True, "message": "Verification code sent (or printed to server console if email failed)."}

@app.post("/auth/verify")
async def verify(in_data: VerifyIn):
    rec = PENDING.get(in_data.email.lower())
    if not rec:
        raise HTTPException(status_code=400, detail="No pending verification for this email")
    if rec["code"] != in_data.code.strip():
        raise HTTPException(status_code=400, detail="Invalid verification code")
    # check expiry
    expires = datetime.fromisoformat(rec["expires_at"])
    if datetime.utcnow() > expires:
        # remove expired pending record
        try:
            del PENDING[in_data.email.lower()]
        except KeyError:
            pass
        raise HTTPException(status_code=400, detail="Verification code expired")

    # create user
    payload = rec["payload"]
    users = load_users()
    # final check
    if find_user_by_email(payload["email"]):
        # remove pending and inform client
        try:
            del PENDING[in_data.email.lower()]
        except KeyError:
            pass
        raise HTTPException(status_code=400, detail="Email already registered")

    user = {
        "id": str(int(datetime.utcnow().timestamp() * 1000)),
        "name": payload["name"].strip(),
        "phone": payload.get("phone",""),
        "userType": payload.get("userType",""),
        "email": payload["email"],
        "password": bcrypt.hash(payload["password"]),  # hashed
        "createdAt": datetime.utcnow().isoformat()+"Z"
    }
    users.append(user)
    save_users(users)

    # clear pending
    try:
        del PENDING[in_data.email.lower()]
    except KeyError:
        pass

    return {"ok": True, "message": "User registered"}

@app.post("/auth/login")
async def login(data: LoginIn):
    user = find_user_by_email(data.email)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    # verify password
    if not bcrypt.verify(data.password, user["password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    # return a minimal user object (in production return a JWT)
    safe = {k:v for k,v in user.items() if k != "password"}
    return {"ok": True, "user": safe}

@app.post("/api/leads")
def create_lead(payload: LeadIn):
    # 1) Write to MySQL
    try:
        with engine.begin() as conn:
            conn.execute(
                text("INSERT INTO leads (name, email) VALUES (:n, :e)"),
                {"n": payload.name, "e": payload.email}
            )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"MySQL error: {e}")

    # # 2) Write to Firestore
    # try:
    #     doc_ref = fs.collection("leads").document()  # auto-id
    #     doc_ref.set({"name": payload.name, "email": payload.email})
    # except Exception as e:
    #     raise HTTPException(status_code=500, detail=f"Firestore error: {e}")

   return {"ok": True}
