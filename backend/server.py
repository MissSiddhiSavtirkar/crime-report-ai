import asyncio
import logging
import os
import re
import time
import unicodedata
import uuid
from collections import defaultdict, deque
from contextlib import suppress
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import List, Literal, Optional

import requests
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pymongo import ASCENDING, DESCENDING, IndexModel, ReturnDocument
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

try:  # launched as `backend.server` (the default)
    from backend.clerk_auth import clerk_router, require_user
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_router, require_user

client = AsyncIOMotorClient(os.environ['MONGO_URL'], tz_aware=True)
db = client[os.environ['DB_NAME']]
logger = logging.getLogger("crimereport")

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
              IndexModel([("role", ASCENDING)], name="role")],
    "citizen_profiles": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
                         IndexModel([("identity_status", ASCENDING)], name="identity_status")],
    "police_stations": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                        IndexModel([("station_code", ASCENDING)], name="station_code", unique=True),
                        IndexModel([("email", ASCENDING)], name="email", unique=True),
                        IndexModel([("district_norm", ASCENDING)], name="district_norm")],
    "reports": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                IndexModel([("reference", ASCENDING)], name="reference", unique=True),
                IndexModel([("citizen_id", ASCENDING), ("idempotency_key", ASCENDING)], name="idem", unique=True),
                IndexModel([("citizen_id", ASCENDING), ("created_at", DESCENDING)], name="citizen_created"),
                IndexModel([("station_id", ASCENDING), ("created_at", DESCENDING)], name="station_created")],
    "report_drafts": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                      IndexModel([("citizen_id", ASCENDING)], name="citizen_id"),
                      IndexModel([("expires_at", ASCENDING)], name="ttl", expireAfterSeconds=0)],
    "case_updates": [IndexModel([("report_id", ASCENDING), ("created_at", ASCENDING)], name="report_created")],
    "emergency_contacts": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                           IndexModel([("citizen_id", ASCENDING)], name="citizen_id")],
    "notifications": [IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created")],
    "audit_logs": [IndexModel([("created_at", DESCENDING)], name="created_desc")],
    "fraud_scans": [IndexModel([("citizen_id", ASCENDING), ("created_at", DESCENDING)], name="citizen_created")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)

app = FastAPI(title="CrimeReport-AI API")
api = APIRouter(prefix="/api")

# ---------- helpers ----------
CATEGORIES = ["Theft", "Harassment", "Assault", "Robbery", "Cyber fraud", "Domestic violence",
              "Missing property", "Vandalism", "Other"]
STATUSES = ["Submitted", "Acknowledged", "Under Review", "In Progress", "Resolved", "Closed"]
LANGUAGES = ["English", "Hindi", "Bengali", "Marathi", "Tamil", "Telugu", "Kannada", "Malayalam", "Gujarati"]
MOBILE_RE = r"^\+?[0-9][0-9 \-]{6,16}$"  # general contact number (stations may use landlines)
IN_MOBILE_RE = r"^[6-9][0-9]{9}$"
IN_MOBILE_MSG = "Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9."
EMAIL_RE = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class Clean(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


def in_mobile(v: str) -> str:
    if not isinstance(v, str) or not re.fullmatch(IN_MOBILE_RE, v.strip()):
        raise ValueError(IN_MOBILE_MSG)
    return v.strip()


def has_letters(v: Optional[str], label: str, n: int = 2) -> Optional[str]:
    if v is not None and v != "" and sum(ch.isalpha() for ch in v) < n:
        raise ValueError(f"{label} must contain meaningful text, not only numbers or symbols")
    return v


def now():
    return datetime.now(timezone.utc)


def new_id():
    return str(uuid.uuid4())


def out(doc):
    if not doc:
        return doc
    doc = dict(doc)
    doc.pop("_id", None)
    for k, v in doc.items():
        if isinstance(v, datetime):
            doc[k] = v.isoformat()
    return doc


def norm(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "")
    s = "".join(ch if unicodedata.category(ch)[0] in "LMN" else " " for ch in s)
    return re.sub(r"\s+", " ", s).strip().upper()


MONTHS = {m: i for i, m in enumerate(["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"], 1)}


def parse_date(s: str) -> Optional[str]:
    s = re.sub(r"\s*[/\-.]\s*", "/", (s or "").upper().strip())
    try:
        if m := re.search(r"(\d{4})/(\d{1,2})/(\d{1,2})", s):
            return date(int(m[1]), int(m[2]), int(m[3])).isoformat()
        if m := re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})", s):
            return date(int(m[3]), int(m[2]), int(m[1])).isoformat()
        if m := re.search(r"(\d{1,2})\s*([A-Z]{3})[A-Z]*\s*,?\s*(\d{4})", s):
            if m[2] in MONTHS:
                return date(int(m[3]), MONTHS[m[2]], int(m[1])).isoformat()
    except ValueError:
        return None
    return None


async def audit(actor: dict, action: str, target: str, details: dict | None = None, uid: str | None = None):
    doc = {"id": uid or new_id(), "actor_id": actor["user_id"], "actor_role": actor["role"],
           "actor_email": actor.get("email", ""), "action": action, "target": target,
           "details": details or {}, "created_at": now()}
    await db.audit_logs.update_one({"id": doc["id"]}, {"$setOnInsert": doc}, upsert=True)


async def notify(user_id: str, title: str, body: str, link: str = "", uid: str | None = None):
    doc = {"id": uid or new_id(), "user_id": user_id, "title": title, "body": body,
           "link": link, "read": False, "created_at": now()}
    await db.notifications.update_one({"id": doc["id"]}, {"$setOnInsert": doc}, upsert=True)


_hits: dict[str, deque] = defaultdict(deque)


def rate_limit(name: str, limit: int, window: int):
    def dep(request: Request):
        ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()
        auth = request.headers.get("authorization", "")[-24:]
        key, t = f"{name}:{ip}:{auth}", time.monotonic()
        q = _hits[key]
        while q and q[0] < t - window:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(status_code=429, detail="Too many requests. Please wait a moment and try again.")
        q.append(t)
    return Depends(dep)


def clerk_api(method: str, path: str, body: dict | None = None):
    return requests.request(method, f"https://api.clerk.com/v1{path}", json=body, timeout=15,
                            headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}",
                                     "User-Agent": "emergent-app", "Content-Type": "application/json"})


def clerk_error(r) -> str:
    try:
        e = r.json()["errors"][0]
        return e.get("long_message") or e.get("message") or "Account service error"
    except Exception:
        return "Account service error"


async def clerk_user(uid: str) -> dict:
    r = await run_in_threadpool(clerk_api, "GET", f"/users/{uid}")
    r.raise_for_status()
    return r.json()


def primary_email(cu: dict) -> tuple[str, bool]:
    emails = cu.get("email_addresses", [])
    pe = next((e for e in emails if e["id"] == cu.get("primary_email_address_id")), emails[0] if emails else None)
    if not pe:
        return "", False
    return pe["email_address"].lower(), (pe.get("verification") or {}).get("status") == "verified"

# ---------- roles ----------
ROLES = ["admin", "police", "citizen"]
DEFAULT_ROLE = "citizen"
RETIRED_ROLES: dict[str, str] = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


def _admin_emails() -> set:
    return {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}


def _is_admin_email(cu: dict) -> bool:
    admins = _admin_emails()
    return any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
               for e in cu.get("email_addresses", []))


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):
        cu = await clerk_user(uid)
        role = "admin" if _is_admin_email(cu) else DEFAULT_ROLE
        email, _ = primary_email(cu)
        await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
        member = await db.users.find_one_and_update(
            {"user_id": uid}, {"$setOnInsert": {"user_id": uid, "role": role, "email": email, "created_at": now()}},
            upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    member = {**member, "env": ENV, "role": effective_role(member["role"])}
    rev, iat = member.get("sessions_revoked_at"), user["claims"].get("iat")
    if rev and iat and iat < rev.timestamp():
        raise HTTPException(status_code=401, detail="Your session has ended. Please sign in again.")
    admins = _admin_emails()
    if member["role"] == "citizen" and admins and (member.get("email", "").lower() in admins or not member.get("email")):
        cu = await clerk_user(uid)
        email, _ = primary_email(cu)
        promote = _is_admin_email(cu)
        await db.users.update_one({"user_id": uid}, {"$set": {"email": email, **({"role": "admin"} if promote else {})}})
        if promote:
            member["role"] = "admin"
            await audit(member, "admin_role_granted_verified_email", uid)
    if member["role"] == "police":
        station = await db.police_stations.find_one({"id": member.get("station_id")}, {"_id": 0})
        if not station or station.get("status") != "active":
            raise HTTPException(status_code=403, detail="This police station account is deactivated.")
        member["station"] = station
    return member


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed")
        return member
    return check


citizen_only = require_role("citizen")
police_only = require_role("police")
admin_only = require_role("admin")


@app.on_event("startup")
async def startup():
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})
    app.state.index_task = asyncio.create_task(ensure_indexes())

# ---------- models ----------
class ProfileIn(Clean):
    full_name: str = Field(min_length=2, max_length=100)
    dob: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    mobile: str
    language: Literal[tuple(LANGUAGES)] = "English"

    _mob = field_validator("mobile")(classmethod(lambda cls, v: in_mobile(v)))

    @field_validator("full_name")
    @classmethod
    def name_ok(cls, v):
        v = unicodedata.normalize("NFC", re.sub(r"\s+", " ", v).strip())
        if len(v) < 2 or sum(unicodedata.category(c)[0] == "L" for c in v) < 2 or unicodedata.category(v[0])[0] != "L" or any(
                unicodedata.category(c)[0] not in "LM" and c not in " .'-" for c in v):
            raise ValueError("Use letters (any language), spaces, dots, apostrophes or hyphens")
        return v

    @field_validator("dob")
    @classmethod
    def dob_valid(cls, v):
        try:
            d = date.fromisoformat(v)
        except ValueError:
            raise ValueError("Enter a valid date of birth")
        if d > date.today() or d.year < 1900:
            raise ValueError("Date of birth must be a real date and not in the future")
        return v


class IdentityCheckIn(BaseModel):
    extracted_name: str = Field("", max_length=150)
    extracted_dob: str = Field("", max_length=60)


class EmergencyPrefsIn(BaseModel):
    sos_mode: Literal["normal", "silent"] = "normal"
    audio_opt_in: bool = False
    shake_enabled: bool = False
    share_location: bool = True
    emergency_district: Optional[str] = Field(None, max_length=80)
    completed: bool = True


class ContactIn(Clean):
    name: str = Field(min_length=2, max_length=80)
    relationship: str = Field(min_length=2, max_length=40)
    mobile: str
    email: Optional[str] = Field(None, max_length=120)

    _mob = field_validator("mobile")(classmethod(lambda cls, v: in_mobile(v)))
    _nm = field_validator("name")(classmethod(lambda cls, v: has_letters(v, "Name")))
    _rel = field_validator("relationship")(classmethod(lambda cls, v: has_letters(v, "Relationship")))

    @field_validator("email")
    @classmethod
    def email_ok(cls, v):
        if v in (None, ""):
            return None
        if not re.match(EMAIL_RE, v):
            raise ValueError("Enter a valid email address")
        return v.lower()


class ReportFields(Clean):
    category: Optional[Literal[tuple(CATEGORIES)]] = None
    title: Optional[str] = Field(None, max_length=120)
    description: Optional[str] = Field(None, max_length=5000)
    incident_date: Optional[str] = Field(None, pattern=r"^(\d{4}-\d{2}-\d{2})?$")
    incident_time: Optional[str] = Field(None, pattern=r"^(\d{2}:\d{2})?$")
    address: Optional[str] = Field(None, max_length=300)
    district: Optional[str] = Field(None, max_length=80)
    latitude: Optional[float] = Field(None, ge=-90, le=90)
    longitude: Optional[float] = Field(None, ge=-180, le=180)
    additional_details: Optional[str] = Field(None, max_length=2000)
    evidence_ids: List[str] = Field(default_factory=list, max_length=20)
    sos_id: Optional[str] = None


class ReportIn(ReportFields):
    category: Literal[tuple(CATEGORIES)]
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(min_length=10, max_length=5000)
    address: Optional[str] = Field(None, max_length=300)
    district: Optional[str] = Field(None, max_length=80)
    idempotency_key: str = Field(min_length=8, max_length=64)
    draft_id: Optional[str] = None

    _tt = field_validator("title")(classmethod(lambda cls, v: has_letters(v, "Title")))
    _ds = field_validator("description")(classmethod(lambda cls, v: has_letters(v, "Description", 5)))

    @field_validator("incident_time")
    @classmethod
    def time_ok(cls, v):
        if v:
            h, m = map(int, v.split(":"))
            if h > 23 or m > 59:
                raise ValueError("Enter a valid time (HH:MM)")
        return v or None

    @model_validator(mode="after")
    def location_ok(self):
        online = self.category == "Cyber fraud"
        if not online and len(self.address or "") < 3:
            raise ValueError("Incident address or landmark is required (at least 3 characters)")
        if not online and len(self.district or "") < 2:
            raise ValueError("District is required for routing to a station")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Provide both latitude and longitude, or neither")
        self.address = self.address or ("Online / not applicable" if online else self.address)
        self.district = self.district or ""
        return self

    @field_validator("incident_date")
    @classmethod
    def not_future(cls, v):
        if v and date.fromisoformat(v) > date.today() + timedelta(days=1):
            raise ValueError("Incident date cannot be in the future")
        return v or None


class StationBase(Clean):
    name: str = Field(min_length=3, max_length=120)
    phone: str = Field(pattern=MOBILE_RE)
    address: str = Field(min_length=3, max_length=300)
    district: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    jurisdiction: List[str] = Field(default_factory=list, max_length=50)
    latitude: Optional[float] = Field(None, ge=-90, le=90)
    longitude: Optional[float] = Field(None, ge=-180, le=180)


class StationCreate(StationBase):
    station_code: str = Field(min_length=3, max_length=30, pattern=r"^[A-Za-z0-9\-]+$")
    email: str = Field(pattern=EMAIL_RE, max_length=120)
    password: str = Field(min_length=8, max_length=72)


class StationStatusIn(BaseModel):
    status: Literal["active", "inactive"]


class PasswordIn(BaseModel):
    password: str = Field(min_length=8, max_length=72)


class StatusUpdateIn(Clean):
    status: Literal[tuple(STATUSES)]
    expected_status: Optional[Literal[tuple(STATUSES)]] = None
    remark: Optional[str] = Field(None, max_length=2000)
    visibility: Literal["citizen", "internal"] = "citizen"


class RemarkIn(Clean):
    remark: str = Field(min_length=2, max_length=2000)
    visibility: Literal["citizen", "internal"] = "citizen"


class TransferIn(BaseModel):
    station_id: str
    reason: Optional[str] = Field(None, max_length=500)


class ReviewDecisionIn(BaseModel):
    decision: Literal["matched", "mismatched"]
    note: Optional[str] = Field(None, max_length=500)


class RoleIn(BaseModel):
    role: str

# ---------- me / citizen profile ----------
@api.get("/")
async def root():
    return {"service": "CrimeReport-AI", "phase": 1}


@api.get("/me")
async def me(member: dict = Depends(current_member)):
    res = {"user_id": member["user_id"], "role": member["role"], "email": member.get("email", "")}
    if member["role"] == "citizen":
        res["profile"] = out(await db.citizen_profiles.find_one({"user_id": member["user_id"]}))
    if member["role"] == "police":
        st = member["station"]
        res["station"] = {k: st.get(k) for k in ("id", "station_code", "name", "district", "state", "email")}
    res["unread_notifications"] = await db.notifications.count_documents({"user_id": member["user_id"], "read": False})
    return res


@api.put("/citizen/profile", dependencies=[rate_limit("profile", 20, 60)])
async def save_profile(body: ProfileIn, member: dict = Depends(citizen_only)):
    uid = member["user_id"]
    cu = await clerk_user(uid)
    email, verified = primary_email(cu)
    existing = await db.citizen_profiles.find_one({"user_id": uid})
    data = body.model_dump()
    update = {**data, "email": email, "email_verified": verified, "updated_at": now()}
    if existing and existing.get("mobile") != data["mobile"]:
        update["mobile_verified"] = False
    if existing and (norm(existing["full_name"]) != norm(data["full_name"]) or existing["dob"] != data["dob"]):
        update["identity_status"] = "pending"
        update["identity_result"] = None
    defaults = {"user_id": uid, "identity_status": "pending", "identity_result": None, "identity_attempts": 0,
                "mobile_verified": False, "sos_mode": "normal", "audio_opt_in": False,
                "emergency_setup": "not_started", "created_at": now()}
    on_insert = {k: v for k, v in defaults.items() if k not in update}
    await db.citizen_profiles.update_one({"user_id": uid}, {"$set": update, "$setOnInsert": on_insert}, upsert=True)
    return out(await db.citizen_profiles.find_one({"user_id": uid}))


async def require_profile(uid: str) -> dict:
    p = await db.citizen_profiles.find_one({"user_id": uid})
    if not p:
        raise HTTPException(status_code=400, detail="Complete your personal information first")
    return p


@api.post("/citizen/identity-check", dependencies=[rate_limit("idcheck", 10, 60)])
async def identity_check(body: IdentityCheckIn, member: dict = Depends(citizen_only)):
    p = await require_profile(member["user_id"])
    reg_name, ext_name = norm(p["full_name"]), norm(body.extracted_name)
    name_match = bool(ext_name) and (reg_name == ext_name or sorted(reg_name.split()) == sorted(ext_name.split()))
    ext_dob = parse_date(body.extracted_dob)
    dob_match = ext_dob is not None and ext_dob == p["dob"]
    status = "matched" if name_match and dob_match else "mismatched"
    result = {"name_match": name_match, "dob_match": dob_match, "extracted_name": body.extracted_name.strip(),
              "extracted_dob": ext_dob or body.extracted_dob.strip(), "registered_name": p["full_name"],
              "registered_dob": p["dob"], "checked_at": now().isoformat(), "method": "local_ocr_demo"}
    await db.citizen_profiles.update_one({"user_id": member["user_id"]}, {
        "$set": {"identity_status": status, "identity_result": result}, "$inc": {"identity_attempts": 1}})
    return {"identity_status": status, "result": result}


@api.post("/citizen/identity-review", dependencies=[rate_limit("idreview", 5, 60)])
async def request_review(member: dict = Depends(citizen_only)):
    await require_profile(member["user_id"])
    await db.citizen_profiles.update_one({"user_id": member["user_id"]},
                                         {"$set": {"identity_status": "manual_review", "review_requested_at": now()}})
    return {"identity_status": "manual_review"}


@api.put("/citizen/emergency-prefs")
async def emergency_prefs(body: EmergencyPrefsIn, member: dict = Depends(citizen_only)):
    await require_profile(member["user_id"])
    await db.citizen_profiles.update_one({"user_id": member["user_id"]}, {"$set": {
        "sos_mode": body.sos_mode, "audio_opt_in": body.audio_opt_in, "shake_enabled": body.shake_enabled,
        "share_location": body.share_location, "emergency_district": (body.emergency_district or "").strip() or None,
        "emergency_setup": "completed" if body.completed else "skipped", "updated_at": now()}})
    return out(await db.citizen_profiles.find_one({"user_id": member["user_id"]}))

# ---------- guardian contacts ----------
@api.get("/contacts")
async def list_contacts(member: dict = Depends(citizen_only)):
    docs = await db.emergency_contacts.find({"citizen_id": member["user_id"]}).sort("created_at", 1).to_list(20)
    return [out(d) for d in docs]


@api.post("/contacts", dependencies=[rate_limit("contacts", 20, 60)])
async def add_contact(body: ContactIn, member: dict = Depends(citizen_only)):
    if await db.emergency_contacts.count_documents({"citizen_id": member["user_id"]}) >= 5:
        raise HTTPException(status_code=400, detail="You can save up to 5 trusted guardians")
    if await db.emergency_contacts.find_one({"citizen_id": member["user_id"], "mobile": body.mobile}):
        raise HTTPException(status_code=409, detail="A guardian with this mobile number is already saved")
    doc = {"id": new_id(), "citizen_id": member["user_id"], **body.model_dump(), "created_at": now(), "updated_at": now()}
    await db.emergency_contacts.insert_one(doc)
    return out(doc)


@api.put("/contacts/{cid}")
async def edit_contact(cid: str, body: ContactIn, member: dict = Depends(citizen_only)):
    doc = await db.emergency_contacts.find_one_and_update(
        {"id": cid, "citizen_id": member["user_id"]}, {"$set": {**body.model_dump(), "updated_at": now()}},
        return_document=ReturnDocument.AFTER)
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    return out(doc)


@api.delete("/contacts/{cid}")
async def delete_contact(cid: str, member: dict = Depends(citizen_only)):
    if (await db.emergency_contacts.delete_one({"id": cid, "citizen_id": member["user_id"]})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"ok": True}

# ---------- routing ----------
async def route_station(district: str) -> tuple[Optional[dict], str]:
    """Returns (station, reason); reason is matched | ambiguous | unmatched."""
    d = norm(district)
    if not d:
        return None, "unmatched"
    stations = await db.police_stations.find({"status": "active"}, {"_id": 0}).sort("created_at", 1).to_list(1000)
    hits = [s for s in stations if d in {norm(j) for j in s.get("jurisdiction", [])}]
    if not hits:
        hits = [s for s in stations if s.get("district_norm") == d]
    if len(hits) == 1:
        return hits[0], "matched"
    return None, "ambiguous" if hits else "unmatched"


async def next_reference() -> str:
    year = now().year
    c = await db.counters.find_one_and_update({"_id": f"reports_{year}"}, {"$inc": {"seq": 1}},
                                              upsert=True, return_document=ReturnDocument.AFTER)
    return f"CR-{year}-{c['seq']:06d}"


async def add_update(report_id: str, actor: dict, kind: str, text: str, visibility: str = "citizen", uid: str | None = None, **extra):
    doc = {"id": uid or new_id(), "report_id": report_id, "type": kind, "text": text,
           "visibility": visibility, "actor_role": actor["role"],
           "actor_name": actor.get("display_name", actor["role"].title()), "created_at": now(), **extra}
    await db.case_updates.update_one({"id": doc["id"]}, {"$setOnInsert": doc}, upsert=True)

# ---------- citizen reports ----------
CITIZEN_REPORT_FIELDS = {"_id": 0, "idempotency_key": 0, "district_norm": 0}


async def station_names(ids) -> dict:
    ids = [i for i in set(ids) if i]
    docs = await db.police_stations.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "name": 1}).to_list(len(ids) or 1)
    return {d["id"]: d["name"] for d in docs}


async def finalize_report(doc: dict, member: dict):
    """Idempotent post-insert steps (fixed ids), so a retry repairs a partially written history."""
    rid, uid = doc["id"], doc["citizen_id"]
    await add_update(rid, {**member, "display_name": "You"}, "submitted", "Complaint submitted", uid=f"{rid}:submitted", to_status="Submitted")
    sys_actor = {"user_id": "system", "role": "system", "display_name": "Routing system"}
    if doc.get("station_id"):
        st = await db.police_stations.find_one({"id": doc["station_id"]}, {"name": 1})
        await add_update(rid, sys_actor, "assigned", f"Routed to {st['name']} based on the incident district", uid=f"{rid}:routed")
    else:
        why = "more than one station matches this area" if doc.get("routing_reason") == "ambiguous" else "no configured station matches this area"
        await add_update(rid, sys_actor, "queued", f"Placed in the administrative review queue ({why})", uid=f"{rid}:routed")
    if doc.get("evidence_ids"):
        await db.evidence.update_many({"id": {"$in": doc["evidence_ids"]}, "owner_id": uid, "report_id": None},
                                      {"$set": {"report_id": rid, "draft_id": None}})
    if doc.get("draft_id"):
        await db.report_drafts.delete_one({"id": doc["draft_id"], "citizen_id": uid})
    await audit(member, "report_submitted", doc["reference"], {"station_id": doc.get("station_id"), "routing": doc.get("routing_reason")}, uid=f"{rid}:audit")
    await notify(uid, "Complaint submitted", f"Your complaint {doc['reference']} has been recorded.", f"/citizen/reports/{rid}", uid=f"{rid}:notify")
    await db.reports.update_one({"id": rid}, {"$set": {"history_complete": True}})


async def _existing_report(uid: str, key: str, member: dict):
    existing = await db.reports.find_one({"citizen_id": uid, "idempotency_key": key}, {"_id": 0})
    if not existing:
        return None
    if not existing.get("history_complete", True):
        await finalize_report(existing, member)
    names = await station_names([existing.get("station_id")])
    res = out({k: v for k, v in existing.items() if k not in ("idempotency_key", "district_norm")})
    return {**res, "station_name": names.get(existing.get("station_id")), "duplicate": True}


@api.post("/reports", dependencies=[rate_limit("report_submit", 5, 60)])
async def submit_report(body: ReportIn, member: dict = Depends(citizen_only)):
    uid = member["user_id"]
    await require_profile(uid)
    if existing := await _existing_report(uid, body.idempotency_key, member):
        return existing
    station, reason = await route_station(body.district)
    owned = await db.evidence.distinct("id", {"id": {"$in": body.evidence_ids}, "owner_id": uid})
    data = body.model_dump(exclude={"idempotency_key", "evidence_ids"})
    doc = {"id": new_id(), "reference": await next_reference(), "citizen_id": uid, **data, "evidence_ids": owned,
           "district_norm": norm(body.district), "status": "Submitted", "routing_reason": reason,
           "station_id": station["id"] if station else None, "idempotency_key": body.idempotency_key,
           "history_complete": False, "created_at": now(), "updated_at": now()}
    try:
        await db.reports.insert_one(doc)
    except DuplicateKeyError:
        return await _existing_report(uid, body.idempotency_key, member)
    await finalize_report(doc, member)
    res = out({k: v for k, v in doc.items() if k not in ("idempotency_key", "district_norm", "_id")})
    res["station_name"] = station["name"] if station else None
    return res


@api.get("/reports")
async def my_reports(member: dict = Depends(citizen_only)):
    docs = await db.reports.find({"citizen_id": member["user_id"]}, CITIZEN_REPORT_FIELDS).sort("created_at", -1).to_list(500)
    names = await station_names(d.get("station_id") for d in docs)
    return [{**out(d), "station_name": names.get(d.get("station_id"))} for d in docs]


@api.get("/reports/{rid}")
async def my_report(rid: str, member: dict = Depends(citizen_only)):
    doc = await db.reports.find_one({"id": rid, "citizen_id": member["user_id"]}, CITIZEN_REPORT_FIELDS)
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    ups = await db.case_updates.find({"report_id": rid, "visibility": "citizen"}, {"_id": 0}).sort("created_at", 1).to_list(500)
    names = await station_names([doc.get("station_id")])
    return {**out(doc), "station_name": names.get(doc.get("station_id")), "updates": [out(u) for u in ups]}

# ---------- drafts ----------
DRAFT_TTL = timedelta(hours=24)


def live_draft(uid: str, did: str | None = None) -> dict:
    q = {"citizen_id": uid, "expires_at": {"$gt": now()}}
    if did:
        q["id"] = did
    return q


@api.get("/drafts")
async def list_drafts(member: dict = Depends(citizen_only)):
    docs = await db.report_drafts.find(live_draft(member["user_id"])).sort("updated_at", -1).to_list(20)
    return [out(d) for d in docs]


@api.get("/drafts/{did}")
async def get_draft(did: str, member: dict = Depends(citizen_only)):
    doc = await db.report_drafts.find_one(live_draft(member["user_id"], did))
    if not doc:
        raise HTTPException(status_code=404, detail="Draft not found or expired")
    return out(doc)


@api.post("/drafts", dependencies=[rate_limit("drafts", 20, 60)])
async def create_draft(body: ReportFields, member: dict = Depends(citizen_only)):
    if await db.report_drafts.count_documents(live_draft(member["user_id"])) >= 10:
        raise HTTPException(status_code=400, detail="You can keep up to 10 drafts. Delete one first.")
    t = now()
    doc = {"id": new_id(), "citizen_id": member["user_id"], "data": body.model_dump(), "created_at": t,
           "updated_at": t, "expires_at": t + DRAFT_TTL}
    await db.report_drafts.insert_one(doc)
    return out(doc)


@api.put("/drafts/{did}", dependencies=[rate_limit("drafts", 20, 60)])
async def update_draft(did: str, body: ReportFields, member: dict = Depends(citizen_only)):
    doc = await db.report_drafts.find_one_and_update(live_draft(member["user_id"], did),
                                                     {"$set": {"data": body.model_dump(), "updated_at": now()}},
                                                     return_document=ReturnDocument.AFTER)
    if not doc:
        raise HTTPException(status_code=404, detail="Draft not found or expired")
    return out(doc)


@api.delete("/drafts/{did}")
async def delete_draft(did: str, member: dict = Depends(citizen_only)):
    if (await db.report_drafts.delete_one({"id": did, "citizen_id": member["user_id"]})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Draft not found or expired")
    return {"ok": True}

# ---------- notifications ----------
@api.get("/notifications")
async def list_notifications(member: dict = Depends(current_member)):
    docs = await db.notifications.find({"user_id": member["user_id"]}).sort("created_at", -1).to_list(30)
    return [out(d) for d in docs]


@api.post("/notifications/read-all")
async def read_all(member: dict = Depends(current_member)):
    await db.notifications.update_many({"user_id": member["user_id"], "read": False}, {"$set": {"read": True}})
    return {"ok": True}

# ---------- police ----------
def police_actor(member: dict) -> dict:
    return {**member, "display_name": member["station"]["name"]}


async def police_report(rid: str, member: dict) -> dict:
    doc = await db.reports.find_one({"id": rid, "station_id": member["station"]["id"]}, {"_id": 0, "idempotency_key": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    return doc


@api.get("/police/stats")
async def police_stats(member: dict = Depends(police_only)):
    rows = await db.reports.aggregate([{"$match": {"station_id": member["station"]["id"]}},
                                       {"$group": {"_id": "$status", "n": {"$sum": 1}}}]).to_list(20)
    by = {r["_id"]: r["n"] for r in rows}
    return {"total": sum(by.values()),
            "pending": sum(by.get(s, 0) for s in ("Submitted", "Acknowledged", "Under Review")),
            "in_progress": by.get("In Progress", 0),
            "resolved": by.get("Resolved", 0) + by.get("Closed", 0),
            "by_status": {s: by.get(s, 0) for s in STATUSES}}


@api.get("/police/reports")
async def police_reports(member: dict = Depends(police_only), q: str = Query("", max_length=100),
                         category: str = "", status: str = "", limit: int = Query(100, ge=1, le=500)):
    filt: dict = {"station_id": member["station"]["id"]}
    if category in CATEGORIES:
        filt["category"] = category
    if status in STATUSES:
        filt["status"] = status
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        filt["$or"] = [{"reference": rx}, {"title": rx}, {"district": rx}, {"address": rx}]
    docs = await db.reports.find(filt, {"_id": 0, "id": 1, "reference": 1, "title": 1, "category": 1, "status": 1,
                                        "district": 1, "incident_date": 1, "created_at": 1, "updated_at": 1}
                                 ).sort("created_at", -1).to_list(limit)
    return [out(d) for d in docs]


@api.get("/police/reports/{rid}")
async def police_report_detail(rid: str, member: dict = Depends(police_only)):
    doc = await police_report(rid, member)
    p = await db.citizen_profiles.find_one({"user_id": doc["citizen_id"]}, {"_id": 0})
    citizen = {k: (p or {}).get(k) for k in ("full_name", "mobile", "email", "language", "identity_status")}
    ups = await db.case_updates.find({"report_id": rid}, {"_id": 0}).sort("created_at", 1).to_list(500)
    await audit(member, "citizen_info_viewed", doc["reference"], {"station_id": member["station"]["id"]})
    doc.pop("citizen_id", None)
    return {**out(doc), "citizen": citizen, "updates": [out(u) for u in ups]}


@api.post("/police/reports/{rid}/status", dependencies=[rate_limit("status", 30, 60)])
async def police_update_status(rid: str, body: StatusUpdateIn, member: dict = Depends(police_only)):
    doc = await police_report(rid, member)
    expected = body.expected_status or doc["status"]
    if body.status == expected:
        raise HTTPException(status_code=400, detail="Report already has this status")
    r = await db.reports.update_one({"id": rid, "station_id": member["station"]["id"], "status": expected},
                                    {"$set": {"status": body.status, "updated_at": now()}})
    if r.matched_count == 0:
        raise HTTPException(status_code=409, detail="This case changed (status update or transfer). Reload and try again.")
    actor = police_actor(member)
    await add_update(rid, actor, "status", f"Status changed from {expected} to {body.status}",
                     from_status=expected, to_status=body.status)
    if body.remark and body.remark.strip():
        await add_update(rid, actor, "remark", body.remark.strip(), body.visibility)
    await audit(member, "status_changed", doc["reference"], {"from": doc["status"], "to": body.status})
    await notify(doc["citizen_id"], "Complaint status updated",
                 f"{doc['reference']} is now '{body.status}'.", f"/citizen/reports/{rid}")
    return {"ok": True, "status": body.status}


@api.post("/police/reports/{rid}/remarks", dependencies=[rate_limit("remark", 30, 60)])
async def police_remark(rid: str, body: RemarkIn, member: dict = Depends(police_only)):
    doc = await police_report(rid, member)
    r = await db.reports.update_one({"id": rid, "station_id": member["station"]["id"]}, {"$set": {"updated_at": now()}})
    if r.matched_count == 0:
        raise HTTPException(status_code=409, detail="This case is no longer assigned to your station.")
    await add_update(rid, police_actor(member), "remark", body.remark.strip(), body.visibility)
    if body.visibility == "citizen":
        await notify(doc["citizen_id"], "New officer remark", f"An officer added a remark on {doc['reference']}.",
                     f"/citizen/reports/{rid}")
    return {"ok": True}

# ---------- admin ----------
@api.get("/admin/overview")
async def admin_overview(member: dict = Depends(admin_only)):
    return {"citizens": await db.users.count_documents({"role": "citizen", **IN_ENV}),
            "stations": await db.police_stations.count_documents({}),
            "active_stations": await db.police_stations.count_documents({"status": "active"}),
            "reports": await db.reports.count_documents({}),
            "unassigned": await db.reports.count_documents({"station_id": None}),
            "manual_review": await db.citizen_profiles.count_documents({"identity_status": "manual_review"})}


def mask(m: str | None) -> str:
    return (m[:3] + "*****" + m[-2:]) if m and len(m) > 6 else "—"


@api.get("/admin/citizens")
async def admin_citizens(member: dict = Depends(admin_only), identity_status: str = ""):
    filt = {"identity_status": identity_status} if identity_status else {}
    docs = await db.citizen_profiles.find(filt, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return [{"user_id": d["user_id"], "full_name": d["full_name"], "email": d.get("email"),
             "email_verified": d.get("email_verified", False), "mobile_masked": mask(d.get("mobile")),
             "identity_status": d.get("identity_status"), "created_at": out(d)["created_at"]} for d in docs]


@api.get("/admin/citizens/{uid}")
async def admin_citizen(uid: str, member: dict = Depends(admin_only)):
    d = await db.citizen_profiles.find_one({"user_id": uid}, {"_id": 0})
    if not d:
        raise HTTPException(status_code=404, detail="Not found")
    await audit(member, "citizen_record_viewed", uid)
    return {**out(d), "report_count": await db.reports.count_documents({"citizen_id": uid})}


@api.post("/admin/citizens/{uid}/identity-review")
async def admin_identity_decision(uid: str, body: ReviewDecisionIn, member: dict = Depends(admin_only)):
    r = await db.citizen_profiles.update_one({"user_id": uid}, {"$set": {
        "identity_status": body.decision, "reviewed_by": member.get("email"), "reviewed_at": now(),
        "review_note": body.note}})
    if r.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await audit(member, "identity_review_decision", uid, {"decision": body.decision})
    return {"identity_status": body.decision}


@api.get("/admin/stations")
async def admin_stations(member: dict = Depends(admin_only)):
    docs = await db.police_stations.find({}, {"_id": 0, "clerk_user_id": 0, "district_norm": 0}).sort("created_at", 1).to_list(1000)
    counts = {r["_id"]: r["n"] for r in await db.reports.aggregate(
        [{"$group": {"_id": "$station_id", "n": {"$sum": 1}}}]).to_list(1000)}
    return [{**out(d), "report_count": counts.get(d["id"], 0)} for d in docs]


def clean_juris(items: list[str]) -> list[str]:
    return sorted({re.sub(r"\s+", " ", j).strip() for j in items if j and j.strip()})


async def revoke_sessions(clerk_id: str):
    """Reject every token issued before now (backend) and revoke active Clerk sessions."""
    await db.users.update_one({"user_id": clerk_id}, {"$set": {"sessions_revoked_at": now()}})
    r = await run_in_threadpool(clerk_api, "GET", f"/sessions?user_id={clerk_id}&status=active")
    if r.status_code < 300:
        for s in r.json() if isinstance(r.json(), list) else r.json().get("data", []):
            await run_in_threadpool(clerk_api, "POST", f"/sessions/{s['id']}/revoke")


@api.post("/admin/stations", dependencies=[rate_limit("station_create", 10, 60)])
async def admin_create_station(body: StationCreate, member: dict = Depends(admin_only)):
    email, code = body.email.lower().strip(), body.station_code.upper().strip()
    if await db.police_stations.find_one({"$or": [{"station_code": code}, {"email": email}]}):
        raise HTTPException(status_code=409, detail="A station with this ID or email already exists")
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=409, detail="This email already belongs to an app account")
    r = await run_in_threadpool(clerk_api, "POST", "/users", {"email_address": [email], "password": body.password})
    created = r.status_code < 300
    if created:
        clerk_id = r.json()["id"]
    else:
        # Recover an orphan login left by an earlier failed provisioning (no app record references it).
        q = await run_in_threadpool(clerk_api, "GET", f"/users?email_address={requests.utils.quote(email)}")
        orphan = q.json()[0] if q.status_code < 300 and q.json() else None
        if not orphan or await db.users.find_one({"user_id": orphan["id"]}):
            raise HTTPException(status_code=400, detail=clerk_error(r))
        p = await run_in_threadpool(clerk_api, "PATCH", f"/users/{orphan['id']}", {"password": body.password, "sign_out_of_other_sessions": True})
        if p.status_code >= 300:
            raise HTTPException(status_code=400, detail=clerk_error(p))
        clerk_id = orphan["id"]
    sid = new_id()
    doc = {"id": sid, "station_code": code, "email": email,
           **body.model_dump(exclude={"password", "email", "station_code"}),
           "jurisdiction": clean_juris(body.jurisdiction), "district_norm": norm(body.district),
           "status": "active", "clerk_user_id": clerk_id, "created_at": now(), "updated_at": now()}
    try:
        await db.police_stations.insert_one(doc)
        await db.users.update_one({"user_id": clerk_id}, {"$set": {
            "role": "police", "station_id": sid, "email": email, "env": ENV, "created_at": now()}}, upsert=True)
    except Exception as exc:
        await db.police_stations.delete_one({"id": sid})
        await db.users.delete_one({"user_id": clerk_id, "station_id": sid})
        if created:
            await run_in_threadpool(clerk_api, "DELETE", f"/users/{clerk_id}")
        logger.error("station provisioning rolled back: %s", exc)
        raise HTTPException(status_code=409 if isinstance(exc, DuplicateKeyError) else 500,
                            detail="Station could not be created; nothing was saved. Please try again.")
    await audit(member, "police_station_created", code, {"station_id": sid, "email": email})
    return out({k: v for k, v in doc.items() if k not in ("clerk_user_id", "district_norm")})


@api.put("/admin/stations/{sid}")
async def admin_edit_station(sid: str, body: StationBase, member: dict = Depends(admin_only)):
    data = {**body.model_dump(), "jurisdiction": clean_juris(body.jurisdiction), "district_norm": norm(body.district),
            "updated_at": now()}
    doc = await db.police_stations.find_one_and_update({"id": sid}, {"$set": data}, return_document=ReturnDocument.AFTER,
                                                       projection={"_id": 0, "clerk_user_id": 0, "district_norm": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    await audit(member, "police_station_updated", doc["station_code"])
    return out(doc)


@api.post("/admin/stations/{sid}/status")
async def admin_station_status(sid: str, body: StationStatusIn, member: dict = Depends(admin_only)):
    doc = await db.police_stations.find_one_and_update({"id": sid}, {"$set": {"status": body.status, "updated_at": now()}})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    if body.status == "inactive":
        await revoke_sessions(doc["clerk_user_id"])
    await audit(member, "police_station_" + ("activated" if body.status == "active" else "deactivated"), doc["station_code"])
    return {"ok": True, "status": body.status}


@api.post("/admin/stations/{sid}/reset-password", dependencies=[rate_limit("reset_pw", 10, 60)])
async def admin_reset_password(sid: str, body: PasswordIn, member: dict = Depends(admin_only)):
    doc = await db.police_stations.find_one({"id": sid})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    r = await run_in_threadpool(clerk_api, "PATCH", f"/users/{doc['clerk_user_id']}",
                                {"password": body.password, "sign_out_of_other_sessions": True})
    if r.status_code >= 300:
        raise HTTPException(status_code=400, detail=clerk_error(r))
    await revoke_sessions(doc["clerk_user_id"])
    await audit(member, "police_credentials_reset", doc["station_code"])
    return {"ok": True}


@api.get("/admin/reports")
async def admin_reports(member: dict = Depends(admin_only), station_id: str = "", unassigned: bool = False,
                        status: str = ""):
    filt: dict = {}
    if unassigned:
        filt["station_id"] = None
    elif station_id:
        filt["station_id"] = station_id
    if status in STATUSES:
        filt["status"] = status
    docs = await db.reports.find(filt, {"_id": 0, "id": 1, "reference": 1, "title": 1, "category": 1, "status": 1,
                                        "district": 1, "station_id": 1, "created_at": 1}).sort("created_at", -1).to_list(500)
    names = await station_names(d.get("station_id") for d in docs)
    return [{**out(d), "station_name": names.get(d.get("station_id"))} for d in docs]


@api.get("/admin/reports/{rid}")
async def admin_report(rid: str, member: dict = Depends(admin_only)):
    doc = await db.reports.find_one({"id": rid}, {"_id": 0, "idempotency_key": 0, "citizen_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    ups = await db.case_updates.find({"report_id": rid}, {"_id": 0}).sort("created_at", 1).to_list(500)
    names = await station_names([doc.get("station_id")])
    return {**out(doc), "station_name": names.get(doc.get("station_id")), "updates": [out(u) for u in ups]}


@api.post("/admin/reports/{rid}/transfer")
async def admin_transfer(rid: str, body: TransferIn, member: dict = Depends(admin_only)):
    doc = await db.reports.find_one({"id": rid})
    st = await db.police_stations.find_one({"id": body.station_id, "status": "active"})
    if not doc or not st:
        raise HTTPException(status_code=404, detail="Report or active station not found")
    if doc.get("station_id") == st["id"]:
        raise HTTPException(status_code=400, detail="Report is already assigned to this station")
    r = await db.reports.update_one({"id": rid, "station_id": doc.get("station_id")}, {"$set": {"station_id": st["id"], "updated_at": now()}})
    if r.matched_count == 0:
        raise HTTPException(status_code=409, detail="Report was reassigned meanwhile. Reload and try again.")
    actor = {**member, "display_name": "Administrator"}
    await add_update(rid, actor, "transfer", f"Assigned to {st['name']}", from_station=doc.get("station_id"),
                     to_station=st["id"])
    if body.reason:
        await add_update(rid, actor, "remark", f"Transfer reason: {body.reason}", "internal")
    await audit(member, "report_transferred", doc["reference"], {"from": doc.get("station_id"), "to": st["id"]})
    await notify(doc["citizen_id"], "Complaint reassigned", f"{doc['reference']} is now handled by {st['name']}.",
                 f"/citizen/reports/{rid}")
    return {"ok": True, "station_id": st["id"], "station_name": st["name"]}


@api.get("/admin/audit-logs")
async def admin_audit(member: dict = Depends(admin_only), limit: int = Query(200, ge=1, le=1000)):
    docs = await db.audit_logs.find({}, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return [out(d) for d in docs]


@api.get("/admin/users")
async def list_users(admin: dict = Depends(admin_only)):
    people = await db.users.find(IN_ENV, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return {"roles": ["admin", "citizen"],
            "users": [{**out(p), "role": effective_role(p.get("role"))} for p in people]}


@api.patch("/admin/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(admin_only)):
    if body.role not in ("admin", "citizen"):
        raise HTTPException(status_code=403, detail="Police accounts are managed from Police Stations")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    current = effective_role(target.get("role"))
    if current == "police":
        raise HTTPException(status_code=403, detail="Police accounts are managed from Police Stations")
    if current == "admin" and body.role != "admin" and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1:
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    await audit(admin, "role_changed", user_id, {"from": current, "to": body.role})
    return {"user_id": user_id, "role": body.role}


app.include_router(api)
try:
    from backend.emergency import build_router
except ModuleNotFoundError:
    from emergency import build_router
import sys as _sys
app.include_router(build_router(_sys.modules[__name__]))
try:
    from backend.cyber_ai import build_router as build_cyber
except ModuleNotFoundError:
    from cyber_ai import build_router as build_cyber
app.include_router(build_cyber(_sys.modules[__name__]))
app.include_router(clerk_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
