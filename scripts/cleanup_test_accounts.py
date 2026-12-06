"""Lists (and optionally deletes) temporary TEST accounts created during development.

Only accounts whose email ends with '+clerk_test@example.com' are touched. The owner admin
(ADMIN_EMAIL), real user accounts and police station records are never deleted.

Usage (from /app/backend):
  python3 ../scripts/cleanup_test_accounts.py            # dry run: list only
  python3 ../scripts/cleanup_test_accounts.py --delete   # delete test users' app data + Clerk logins
Police test logins (ps00x+clerk_test@example.com) are kept unless --include-police is passed, because
the demo stations DEMO-PS-001/002 use them.
"""
import os
import sys

import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(os.path.join(os.path.dirname(__file__), "..", "backend", ".env"))
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
owner = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
delete, include_police = "--delete" in sys.argv, "--include-police" in sys.argv

for u in db.users.find({"email": {"$regex": r"\+clerk_test@example\.com$"}}):
    email, role = u.get("email", ""), u.get("role")
    if email.lower() in owner or (role == "police" and not include_police):
        print("KEEP  ", role, email)
        continue
    print("DELETE" if delete else "WOULD DELETE", role, email)
    if not delete:
        continue
    uid = u["user_id"]
    for coll in ("citizen_profiles", "emergency_contacts", "report_drafts", "notifications", "fraud_scans", "sos_credentials"):
        db[coll].delete_many({"user_id": uid} if coll in ("citizen_profiles", "notifications", "sos_credentials") else {"citizen_id": uid})
    if role == "police" and u.get("station_id"):
        db.police_stations.update_one({"id": u["station_id"]}, {"$set": {"status": "inactive"}})
    requests.delete(f"https://api.clerk.com/v1/users/{uid}", headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}"}, timeout=15)
    db.users.delete_one({"user_id": uid})
print("Reports, SOS sessions and evidence are kept for the audit trail." if delete else "Dry run only. Re-run with --delete to apply.")
