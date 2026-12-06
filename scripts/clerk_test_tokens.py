"""Dev-only: ensure Clerk test users exist and print short-lived session tokens as JSON.
Usage: python3 /app/scripts/clerk_test_tokens.py  -> writes /tmp/tokens.json"""
import json
import os
import secrets
import urllib.error
import urllib.parse
import urllib.request

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")
SK = os.environ["CLERK_SECRET_KEY"]
PW = "T-" + secrets.token_urlsafe(18)  # random: test accounts are reached only via tokens, never a shared password
USERS = {"admin": "cr_admin+clerk_test@example.com", "citizen_a": "cr_citizen_a+clerk_test@example.com",
         "citizen_b": "cr_citizen_b+clerk_test@example.com"}


def bapi(path, body=None, method=None):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, method=method or ("POST" if body is not None else "GET"),
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


def ensure(email):
    found = bapi("/users?" + urllib.parse.urlencode({"email_address": email}))
    if found:
        return found[0]["id"]
    return bapi("/users", {"email_address": [email], "password": PW, "skip_password_checks": True})["id"]


def token(uid):
    s = bapi("/sessions", {"user_id": uid})
    return bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 900})["jwt"]


db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
out = {}
for key, email in USERS.items():
    uid = ensure(email)
    if key == "admin":
        db.users.update_one({"user_id": uid}, {"$set": {"role": "admin", "env": "preview", "email": email}}, upsert=True)
    out[key] = {"user_id": uid, "email": email, "token": token(uid)}
for st in db.police_stations.find({"email": {"$regex": r"\+clerk_test@"}}):
    out["station_" + st["station_code"]] = {"user_id": st["clerk_user_id"], "email": st["email"], "token": token(st["clerk_user_id"])}
json.dump(out, open("/tmp/tokens.json", "w"))
print(json.dumps({k: {"user_id": v["user_id"], "email": v["email"]} for k, v in out.items()}, indent=1))
