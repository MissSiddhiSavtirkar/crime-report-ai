"""Emergency protection: SOS sessions, live location, guardian alerts, audio chunks, evidence vault,
police emergency response and admin emergency queue. Built on helpers from server.py (passed in as `c`)."""
import asyncio
import hashlib
import logging
import os
import secrets
from datetime import datetime, timedelta
from html import escape
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool

try:
    from backend import email_service, storage
except ModuleNotFoundError:
    import email_service
    import storage

logger = logging.getLogger("crimereport.emergency")
RESPONSE_ACTIONS = ["Acknowledged", "Response assigned", "Dispatched", "Arrived", "Resolved", "Cancelled"]
CLIENT_EVENTS = ["recording_started", "recording_stopped", "recording_failed", "recording_interrupted",
                 "consent_withdrawn", "location_denied", "location_unavailable", "connection_lost",
                 "connection_restored"]
AUDIO_TYPES = {"audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/aac", "audio/x-m4a"}
UPLOAD_TYPES = AUDIO_TYPES | {"image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm",
                              "video/quicktime", "application/pdf", "text/plain"}
MAX_UPLOAD, MAX_CHUNK = 25 * 1024 * 1024, 5 * 1024 * 1024
TRACK_TTL = timedelta(hours=12)
GRACE = timedelta(minutes=15)
EVIDENCE_PUBLIC = {"_id": 0, "storage_path": 0}


def sha(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def deep(o):
    if isinstance(o, dict):
        return {k: deep(v) for k, v in o.items() if k != "_id"}
    if isinstance(o, list):
        return [deep(v) for v in o]
    return o.isoformat() if isinstance(o, datetime) else o


def pin_hash(pin: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    return f"{salt}${hashlib.pbkdf2_hmac('sha256', pin.encode(), bytes.fromhex(salt), 200_000).hex()}"


def pin_ok(pin: str | None, stored: str) -> bool:
    if not pin:
        return False
    salt = stored.split("$")[0]
    return secrets.compare_digest(pin_hash(pin, salt), stored)


class LocPoint(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: Optional[float] = Field(None, ge=0, le=100000)
    client_ts: Optional[str] = Field(None, max_length=40)


class SosStartIn(BaseModel):
    method: Literal["button", "shake", "guardian_ai"] = "button"
    mode: Optional[Literal["normal", "silent"]] = None
    location: Optional[LocPoint] = None


class LocIn(BaseModel):
    points: List[LocPoint] = Field(min_length=1, max_length=30)


class SosEndIn(BaseModel):
    pin: Optional[str] = Field(None, max_length=12)


class PinIn(BaseModel):
    pin: str = Field(pattern=r"^\d{4,8}$")
    current_pin: Optional[str] = Field(None, max_length=12)


class SosEventIn(BaseModel):
    type: Literal[tuple(CLIENT_EVENTS)]
    detail: Optional[str] = Field(None, max_length=200)


class ResponseIn(BaseModel):
    action: Literal[tuple(RESPONSE_ACTIONS)]
    note: Optional[str] = Field(None, max_length=500)


class AttachIn(BaseModel):
    report_id: Optional[str] = None
    draft_id: Optional[str] = None


class TransferIn(BaseModel):
    station_id: str


def guardian_html(name: str, started: datetime, link: str) -> str:
    when = started.strftime("%d %b %Y, %H:%M UTC")
    return (
        '<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#172554">'
        f'<h2 style="color:#DC2626;margin:0 0 12px">Emergency SOS from {escape(name)}</h2>'
        f'<p>{escape(name)} listed you as a trusted guardian and activated an emergency SOS at <b>{when}</b>.</p>'
        f'<p><a href="{escape(link)}" style="background:#2563EB;color:#ffffff;padding:12px 18px;border-radius:8px;text-decoration:none">'
        'Open live emergency status</a></p>'
        '<p>This private link expires automatically and stops working when the emergency ends.</p>'
        '<p><b>If they may be in danger, call 112 (National Emergency Number) now.</b> For online fraud, call 1930.</p>'
        '<p>Please contact emergency services rather than confronting a suspected attacker yourself.</p>'
        '<p style="font-size:12px;color:#64748B">Sent by CrimeReport-AI, an independent prototype. It is not an official '
        'police service and does not dispatch police.</p></td></tr></table>')


def build_router(c):
    db, now, new_id, out = c.db, c.now, c.new_id, c.out
    r = APIRouter(prefix="/api")

    async def ensure_indexes():
        specs = {
            "sos_sessions": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                             IndexModel([("citizen_id", ASCENDING)], name="one_active", unique=True,
                                        partialFilterExpression={"status": "active"}),
                             IndexModel([("station_id", ASCENDING), ("status", ASCENDING)], name="station_status"),
                             IndexModel([("started_at", DESCENDING)], name="started")],
            "location_updates": [IndexModel([("sos_id", ASCENDING), ("server_ts", ASCENDING)], name="sos_ts")],
            "evidence": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                         IndexModel([("owner_id", ASCENDING), ("created_at", DESCENDING)], name="owner"),
                         IndexModel([("report_id", ASCENDING)], name="report"),
                         IndexModel([("sos_id", ASCENDING), ("seq", ASCENDING)], name="sos_seq", unique=True,
                                    partialFilterExpression={"kind": "sos_audio"})],
            "evidence_access_logs": [IndexModel([("created_at", DESCENDING)], name="created")],
            "guardian_alerts": [IndexModel([("token_hash", ASCENDING)], name="token", unique=True),
                                IndexModel([("sos_id", ASCENDING)], name="sos")],
            "sos_credentials": [IndexModel([("user_id", ASCENDING)], name="user", unique=True)],
        }
        for coll, models in specs.items():
            for m in models:
                try:
                    await db[coll].create_indexes([m])
                except Exception as exc:
                    logger.error("index %s.%s: %s", coll, m.document["name"], exc)
        try:
            await run_in_threadpool(storage.init_storage)
        except Exception as exc:
            logger.error("storage init failed: %s", exc)

    c.app.router.on_startup.append(ensure_indexes)

    def ev(kind: str, text: str, actor: str = "system") -> dict:
        return {"id": new_id(), "type": kind, "text": text, "actor": actor, "at": now()}

    async def push_event(sid: str, kind: str, text: str, actor: str = "system", extra: dict | None = None):
        await db.sos_sessions.update_one({"id": sid}, {"$push": {"events": ev(kind, text, actor)}, **({"$set": extra} if extra else {})})

    async def own_session(sid: str, uid: str, allow_recent: bool = False) -> dict:
        s = await db.sos_sessions.find_one({"id": sid, "citizen_id": uid})
        if not s:
            raise HTTPException(status_code=404, detail="Emergency session not found")
        if s["status"] != "active" and not (allow_recent and s.get("ended_at") and s["ended_at"] > now() - GRACE):
            raise HTTPException(status_code=409, detail="This emergency session has ended")
        return s

    async def evidence_list(q: dict) -> list:
        return [deep(e) for e in await db.evidence.find({**q, "deleted": {"$ne": True}}, EVIDENCE_PUBLIC).sort("created_at", 1).to_list(2000)]

    async def alerts_for(sid: str) -> list:
        return [deep(a) for a in await db.guardian_alerts.find({"sos_id": sid}, {"_id": 0, "token_hash": 0}).to_list(20)]

    async def police_user(station_id: str | None) -> str | None:
        st = await db.police_stations.find_one({"id": station_id}, {"clerk_user_id": 1}) if station_id else None
        return st["clerk_user_id"] if st else None

    async def add_points(s: dict, points: list[LocPoint]):
        t = now()
        docs = [{"id": new_id(), "sos_id": s["id"], "citizen_id": s["citizen_id"], "latitude": p.latitude,
                 "longitude": p.longitude, "accuracy": p.accuracy, "client_ts": p.client_ts, "server_ts": t} for p in points]
        await db.location_updates.insert_many(docs)
        last = {k: docs[-1][k] for k in ("latitude", "longitude", "accuracy", "client_ts", "server_ts")}
        await db.sos_sessions.update_one({"id": s["id"]}, {"$set": {"last_location": last, "conn_lost_notified": False}, "$inc": {"location_count": len(docs)}})
        if not s.get("last_location"):
            await push_event(s["id"], "location", "Live location sharing started")

    # ---------- guardian alerts ----------
    async def alert_guardians(s: dict, origin: str):
        try:
            contacts = await db.emergency_contacts.find({"citizen_id": s["citizen_id"]}).to_list(5)
            if not contacts:
                await push_event(s["id"], "guardians", "No trusted guardians configured — nobody was emailed")
                return
            counts = {"accepted": 0, "failed": 0, "unavailable": 0}
            for ct in contacts:
                token = secrets.token_urlsafe(32)
                a = {"id": new_id(), "sos_id": s["id"], "citizen_id": s["citizen_id"], "contact_id": ct["id"],
                     "contact_name": ct["name"], "channel": "email", "token_hash": sha(token),
                     "expires_at": s["started_at"] + TRACK_TTL, "revoked": False, "status": "queued",
                     "provider": None, "provider_id": None, "error": None, "created_at": now()}
                if not ct.get("email"):
                    a.update(status="unavailable", error="No email address saved for this guardian")
                elif not origin.startswith("https://"):
                    a.update(status="unavailable", error="Secure app address unavailable for the tracking link")
                await db.guardian_alerts.insert_one(a)
                if a["status"] == "queued":
                    res = await email_service.send_email(
                        to=ct["email"], subject=f"Emergency SOS from {s['citizen_name']} — CrimeReport-AI",
                        html=guardian_html(s["citizen_name"], s["started_at"], f"{origin}/track/{token}"))
                    a["status"] = res["status"]
                    await db.guardian_alerts.update_one({"id": a["id"]}, {"$set": {
                        "status": res["status"], "provider": res["provider"], "provider_id": res["provider_id"],
                        "error": res["error"], "updated_at": now()}})
                counts[a["status"] if a["status"] in counts else "failed"] += 1
            await push_event(s["id"], "guardians", f"Guardian emails: {counts['accepted']} accepted by provider, "
                                                   f"{counts['failed']} failed, {counts['unavailable']} unavailable (delivery not confirmed)")
        except Exception as exc:
            logger.exception("guardian alerts failed: %s", exc)
            await push_event(s["id"], "guardians", "Guardian alerts could not be processed")

    # ---------- citizen: SOS ----------
    @r.put("/citizen/sos-pin", dependencies=[c.rate_limit("sos_pin", 5, 60)])
    async def set_pin(body: PinIn, member: dict = Depends(c.citizen_only)):
        cur = await db.sos_credentials.find_one({"user_id": member["user_id"]})
        if cur and not pin_ok(body.current_pin, cur["pin_hash"]):
            raise HTTPException(status_code=403, detail="Current PIN is incorrect")
        await db.sos_credentials.update_one({"user_id": member["user_id"]}, {"$set": {"pin_hash": pin_hash(body.pin), "updated_at": now()}}, upsert=True)
        await db.citizen_profiles.update_one({"user_id": member["user_id"]}, {"$set": {"has_sos_pin": True}})
        return {"ok": True}

    @r.post("/sos", dependencies=[c.rate_limit("sos_start", 6, 60)])
    async def start_sos(body: SosStartIn, request: Request, member: dict = Depends(c.citizen_only)):
        uid = member["user_id"]
        if active := await db.sos_sessions.find_one({"citizen_id": uid, "status": "active"}):
            return {**deep(active), "duplicate": True}
        p = await db.citizen_profiles.find_one({"user_id": uid}) or {}
        mode = body.mode or p.get("sos_mode", "normal")
        district = p.get("emergency_district") or ""
        station, reason = await c.route_station(district) if district else (None, "unmatched")
        t = now()
        route_text = (f"Routed to {station['name']} (demo)" if station else
                      "Sent to the administrator emergency review queue (" + ("several stations match" if reason == "ambiguous" else
                      "no emergency district set or no station matches") + ")")
        doc = {"id": new_id(), "citizen_id": uid, "citizen_name": p.get("full_name") or "Citizen", "mode": mode,
               "method": body.method, "status": "active", "started_at": t, "ended_at": None, "district": district or None,
               "station_id": station["id"] if station else None, "routing_reason": reason,
               "share_location": p.get("share_location", True), "audio_opt_in": p.get("audio_opt_in", False),
               "response_status": "Awaiting acknowledgement", "response_history": [], "acknowledged_at": None,
               "last_location": None, "location_count": 0, "recording": {"status": "not_started", "chunks": 0},
               "events": [ev("activated", f"SOS activated ({mode} mode, via {body.method})", "citizen"), ev("routed", route_text)]}
        try:
            await db.sos_sessions.insert_one(doc)
        except DuplicateKeyError:
            return {**deep(await db.sos_sessions.find_one({"citizen_id": uid, "status": "active"})), "duplicate": True}
        if body.location and doc["share_location"]:
            await add_points(doc, [body.location])
        await c.audit(member, "sos_activated", doc["id"], {"mode": mode, "method": body.method, "station_id": doc["station_id"]})
        if pu := await police_user(doc["station_id"]):
            await c.notify(pu, "Incoming SOS alert", f"Emergency from {doc['citizen_name']} — open the Command Center.", f"/police/emergencies/{doc['id']}")
        asyncio.create_task(alert_guardians(doc, request.headers.get("origin", "")))
        return deep(await db.sos_sessions.find_one({"id": doc["id"]}))

    @r.get("/sos/active")
    async def active_sos(member: dict = Depends(c.citizen_only)):
        s = await db.sos_sessions.find_one({"citizen_id": member["user_id"], "status": "active"})
        if not s:
            return {"session": None}
        return {"session": deep(s), "alerts": await alerts_for(s["id"]),
                "evidence_count": await db.evidence.count_documents({"sos_id": s["id"], "upload_status": "stored", "kind": "sos_audio"})}

    @r.get("/sos")
    async def my_sos(member: dict = Depends(c.citizen_only)):
        docs = await db.sos_sessions.find({"citizen_id": member["user_id"]}, {"_id": 0, "events": 0}).sort("started_at", -1).to_list(50)
        return [deep(d) for d in docs]

    @r.get("/sos/{sid}")
    async def sos_detail(sid: str, member: dict = Depends(c.citizen_only)):
        s = await db.sos_sessions.find_one({"id": sid, "citizen_id": member["user_id"]}, {"_id": 0})
        if not s:
            raise HTTPException(status_code=404, detail="Not found")
        locs = await db.location_updates.find({"sos_id": sid}, {"_id": 0, "citizen_id": 0}).sort("server_ts", 1).to_list(1000)
        return {**deep(s), "locations": deep(locs), "alerts": await alerts_for(sid), "evidence": await evidence_list({"sos_id": sid})}

    @r.post("/sos/{sid}/location", dependencies=[c.rate_limit("sos_loc", 60, 60)])
    async def sos_location(sid: str, body: LocIn, member: dict = Depends(c.citizen_only)):
        s = await own_session(sid, member["user_id"])
        if not s.get("share_location", True):
            raise HTTPException(status_code=403, detail="Location sharing is turned off in your emergency preferences")
        await add_points(s, body.points)
        return {"ok": True, "status": s["status"], "response_status": s["response_status"]}

    @r.post("/sos/{sid}/event", dependencies=[c.rate_limit("sos_event", 30, 60)])
    async def sos_event(sid: str, body: SosEventIn, member: dict = Depends(c.citizen_only)):
        await own_session(sid, member["user_id"], allow_recent=True)
        labels = {"recording_started": "Emergency audio recording started", "recording_stopped": "Audio recording stopped",
                  "recording_failed": "Audio recording unavailable", "recording_interrupted": "Audio recording interrupted (may be incomplete)",
                  "consent_withdrawn": "Recording consent withdrawn by citizen", "location_denied": "Location permission denied",
                  "location_unavailable": "Location unavailable", "connection_lost": "Connection lost on citizen device",
                  "connection_restored": "Connection restored"}
        extra = {"recording.status": body.type.replace("recording_", "")} if body.type.startswith("recording_") or body.type == "consent_withdrawn" else None
        text = labels[body.type] + (f" — {body.detail}" if body.detail else "")
        await push_event(sid, body.type, text, "citizen", extra)
        return {"ok": True}

    @r.post("/sos/{sid}/end", dependencies=[c.rate_limit("sos_end", 8, 60)])
    async def end_sos(sid: str, body: SosEndIn, member: dict = Depends(c.citizen_only)):
        s = await own_session(sid, member["user_id"])
        cred = await db.sos_credentials.find_one({"user_id": member["user_id"]})
        if s.get("pin_locked_until") and s["pin_locked_until"] > now():
            raise HTTPException(status_code=429, detail="Too many wrong PINs. Try again in a few minutes. The emergency is still active.")
        if cred and not pin_ok(body.pin, cred["pin_hash"]):
            fails = s.get("pin_failures", 0) + 1
            lock = {"pin_locked_until": now() + timedelta(minutes=5), "pin_failures": 0} if fails >= 5 else {"pin_failures": fails}
            await db.sos_sessions.update_one({"id": sid}, {"$set": lock})
            await c.audit(member, "sos_end_pin_failed", sid, {"attempt": fails})
            if fails >= 5:
                await push_event(sid, "pin_lock", "5 wrong SOS PIN attempts — stopping locked for 5 minutes")
            raise HTTPException(status_code=403, detail="Incorrect SOS PIN. The emergency is still active.")
        t = now()
        res = await db.sos_sessions.update_one({"id": sid, "status": "active"}, {"$set": {"status": "ended", "ended_at": t, "safety_status": "unconfirmed"},
                                               "$push": {"events": ev("ended", "SOS ended by citizen — location sharing stopped, guardian links revoked", "citizen")}})
        if res.modified_count:
            await db.guardian_alerts.update_many({"sos_id": sid}, {"$set": {"revoked": True, "revoked_at": t}})
            await c.audit(member, "sos_ended", sid)
            if pu := await police_user(s.get("station_id")):
                await c.notify(pu, "SOS ended — safety not yet confirmed", f"{s['citizen_name']} stopped the SOS. Safety is not confirmed yet.", f"/police/emergencies/{sid}")
            asyncio.create_task(guardian_update(s, "ended"))
        return deep(await db.sos_sessions.find_one({"id": sid}))

    @r.post("/sos/{sid}/safe")
    async def confirm_safe(sid: str, member: dict = Depends(c.citizen_only)):
        res = await db.sos_sessions.update_one({"id": sid, "citizen_id": member["user_id"], "status": "ended"},
                                               {"$set": {"safety_status": "confirmed", "safe_at": now()},
                                                "$push": {"events": ev("safe", "Citizen confirmed they are safe", "citizen")}})
        if not res.matched_count:
            raise HTTPException(status_code=404, detail="Ended emergency not found")
        s = await db.sos_sessions.find_one({"id": sid})
        if pu := await police_user(s.get("station_id")):
            await c.notify(pu, "Citizen confirmed safe", f"{s['citizen_name']} confirmed they are safe.", f"/police/emergencies/{sid}")
        asyncio.create_task(guardian_update(s, "safe"))
        return {"ok": True}

    async def guardian_update(s: dict, kind: str):
        """One email per guardian per kind (ended | safe | connection_lost); duplicates are skipped."""
        flag = f"guardian_{kind}_sent"
        claim = await db.sos_sessions.update_one({"id": s["id"], flag: {"$ne": True}}, {"$set": {flag: True}})
        if not claim.modified_count:
            return
        texts = {"ended": ("SOS ended — safety not yet confirmed", "stopped their emergency SOS. They have <b>not yet confirmed</b> they are safe. Please check on them; call 112 if you are worried."),
                 "safe": ("Confirmed safe", "confirmed in the app that they are safe."),
                 "connection_lost": ("SOS connection lost", "has an active SOS but their phone stopped sending updates. The last known location is still shown on your private link while the SOS is active. Call 112 if you are worried.")}
        subject, line = texts[kind]
        sent = 0
        for a in await db.guardian_alerts.find({"sos_id": s["id"], "status": "accepted"}).to_list(10):
            ct = await db.emergency_contacts.find_one({"id": a["contact_id"]})
            if not ct or not ct.get("email"):
                continue
            html = (f'<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#172554">'
                    f'<h2 style="margin:0 0 12px">{escape(subject)}</h2><p>{escape(s["citizen_name"])} {line}</p>'
                    '<p style="font-size:12px;color:#64748B">Sent by CrimeReport-AI, an independent prototype; not an official police service.</p></td></tr></table>')
            res = await email_service.send_email(to=ct["email"], subject=f"{subject}: {s['citizen_name']} — CrimeReport-AI", html=html)
            sent += res["status"] == "accepted"
        await push_event(s["id"], "guardians", f"Guardian update '{subject}': {sent} email(s) accepted by provider")

    async def detect_connection_loss(q: dict):
        cutoff = now() - timedelta(seconds=120)
        stale = await db.sos_sessions.find({**q, "status": "active", "conn_lost_notified": {"$ne": True},
                                            "$or": [{"last_location.server_ts": {"$lt": cutoff}}, {"last_location": None, "started_at": {"$lt": cutoff}}]}).to_list(50)
        for s in stale:
            claim = await db.sos_sessions.update_one({"id": s["id"], "conn_lost_notified": {"$ne": True}}, {"$set": {"conn_lost_notified": True}})
            if not claim.modified_count:
                continue
            await push_event(s["id"], "connection_lost", "No updates from the citizen's device for 2 minutes — showing last known location")
            if pu := await police_user(s.get("station_id")):
                await c.notify(pu, "SOS connection lost", f"No updates from {s['citizen_name']} for 2 minutes.", f"/police/emergencies/{s['id']}")
            asyncio.create_task(guardian_update(s, "connection_lost"))

    @r.post("/sos/{sid}/audio", dependencies=[c.rate_limit("sos_audio", 60, 60)])
    async def sos_audio(sid: str, file: UploadFile = File(...), seq: int = Form(..., ge=0, le=100000),
                        recorded_at: str = Form("", max_length=40), duration_ms: int = Form(0, ge=0, le=600000),
                        member: dict = Depends(c.citizen_only)):
        s = await own_session(sid, member["user_id"], allow_recent=True)
        if not s.get("audio_opt_in"):
            raise HTTPException(status_code=403, detail="Emergency audio recording is not enabled in your preferences")
        if existing := await db.evidence.find_one({"sos_id": sid, "kind": "sos_audio", "seq": seq}, EVIDENCE_PUBLIC):
            return deep(existing)
        ctype = (file.content_type or "").split(";")[0]
        if ctype not in AUDIO_TYPES:
            raise HTTPException(status_code=415, detail="Unsupported audio format")
        data = await file.read(MAX_CHUNK + 1)
        if len(data) > MAX_CHUNK:
            raise HTTPException(status_code=413, detail="Audio segment is too large")
        if len(data) < 1000:
            await push_event(sid, "recording_interrupted", "An audio segment contained no usable audio (microphone muted or blocked) and was not stored", "system")
            raise HTTPException(status_code=422, detail="Audio segment contained no usable audio")
        ext = {"audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav"}.get(ctype, "webm")
        doc = await store_evidence(member["user_id"], data, f"sos-{sid[:8]}-segment{seq:04d}.{ext}", ctype, "sos_audio",
                                   sos_id=sid, seq=seq, recorded_at=recorded_at or None, duration_ms=duration_ms, format="segment")
        await db.sos_sessions.update_one({"id": sid}, {"$set": {"recording.last_chunk_at": now()}, "$inc": {"recording.chunks": 1}})
        return doc

    # ---------- evidence ----------
    async def store_evidence(owner: str, data: bytes, filename: str, ctype: str, kind: str, **links) -> dict:
        eid = new_id()
        ext = (filename.rsplit(".", 1)[-1] if "." in filename else "bin")[:8].lower()
        doc = {"id": eid, "owner_id": owner, "kind": kind, "original_filename": filename[:200], "content_type": ctype,
               "size": len(data), "sha256": hashlib.sha256(data).hexdigest(), "upload_status": "pending",
               "report_id": None, "draft_id": None, "sos_id": None, "created_at": now(), **links}
        await db.evidence.insert_one(doc)
        try:
            res = await run_in_threadpool(storage.put_object, f"{storage.APP_NAME}/evidence/{owner}/{eid}.{ext}", data, ctype)
        except Exception as exc:
            logger.error("evidence upload failed: %s", exc)
            await db.evidence.update_one({"id": eid}, {"$set": {"upload_status": "failed"}})
            raise HTTPException(status_code=502, detail="Secure storage is unavailable. Please retry.")
        await db.evidence.update_one({"id": eid}, {"$set": {"upload_status": "stored", "storage_path": res["path"], "stored_at": now()}})
        return deep(await db.evidence.find_one({"id": eid}, EVIDENCE_PUBLIC))

    async def check_links(uid: str, report_id: str | None, draft_id: str | None, sos_id: str | None):
        if report_id and not await db.reports.find_one({"id": report_id, "citizen_id": uid}):
            raise HTTPException(status_code=404, detail="Report not found")
        if draft_id and not await db.report_drafts.find_one({"id": draft_id, "citizen_id": uid, "expires_at": {"$gt": now()}}):
            raise HTTPException(status_code=404, detail="Draft not found or expired")
        if sos_id and not await db.sos_sessions.find_one({"id": sos_id, "citizen_id": uid}):
            raise HTTPException(status_code=404, detail="Emergency session not found")

    @r.post("/evidence", dependencies=[c.rate_limit("evidence_upload", 20, 60)])
    async def upload_evidence(file: UploadFile = File(...), report_id: str = Form(""), draft_id: str = Form(""),
                              sos_id: str = Form(""), member: dict = Depends(c.citizen_only)):
        uid = member["user_id"]
        await check_links(uid, report_id or None, draft_id or None, sos_id or None)
        ctype = (file.content_type or "").split(";")[0]
        if ctype not in UPLOAD_TYPES:
            raise HTTPException(status_code=415, detail="Allowed: photos, videos, audio, PDF or text files")
        data = await file.read(MAX_UPLOAD + 1)
        if not data or len(data) > MAX_UPLOAD:
            raise HTTPException(status_code=413, detail="File is empty or larger than 25 MB")
        return await store_evidence(uid, data, file.filename or "upload", ctype, "upload",
                                    report_id=report_id or None, draft_id=draft_id or None, sos_id=sos_id or None)

    @r.get("/evidence")
    async def my_evidence(member: dict = Depends(c.citizen_only)):
        return await evidence_list({"owner_id": member["user_id"]})

    @r.post("/evidence/{eid}/attach")
    async def attach(eid: str, body: AttachIn, member: dict = Depends(c.citizen_only)):
        uid = member["user_id"]
        await check_links(uid, body.report_id, body.draft_id, None)
        upd = {"report_id": body.report_id} if body.report_id else {"draft_id": body.draft_id}
        res = await db.evidence.update_one({"id": eid, "owner_id": uid, "upload_status": "stored"}, {"$set": upd})
        if not res.matched_count:
            raise HTTPException(status_code=404, detail="Evidence not found")
        return {"ok": True}

    async def can_police_access(e: dict, station_id: str) -> bool:
        if e.get("report_id") and await db.reports.find_one({"id": e["report_id"], "station_id": station_id}):
            return True
        return bool(e.get("sos_id") and await db.sos_sessions.find_one({"id": e["sos_id"], "station_id": station_id}))

    @r.get("/evidence/{eid}/file", dependencies=[c.rate_limit("evidence_dl", 120, 60)])
    async def evidence_file(eid: str, download: bool = False, member: dict = Depends(c.current_member)):
        e = await db.evidence.find_one({"id": eid, "upload_status": "stored", "deleted": {"$ne": True}})
        ok = e and ((member["role"] == "citizen" and e["owner_id"] == member["user_id"]) or
                    (member["role"] == "police" and await can_police_access(e, member["station"]["id"])))
        if not ok:
            raise HTTPException(status_code=404, detail="Not found")
        await db.evidence_access_logs.insert_one({"id": new_id(), "evidence_id": eid, "actor_id": member["user_id"],
                                                  "actor_role": member["role"], "actor_email": member.get("email", ""),
                                                  "action": "download" if download else "view", "created_at": now()})
        data, _ = await run_in_threadpool(storage.get_object, e["storage_path"])
        name = e["original_filename"].replace('"', "")
        return Response(content=data, media_type=e["content_type"], headers={
            "Content-Disposition": f'{"attachment" if download else "inline"}; filename="{name}"', "Cache-Control": "no-store"})

    # ---------- guardian tracking (token-scoped, public) ----------
    @r.get("/track/{token}", dependencies=[c.rate_limit("track", 40, 60)])
    async def track(token: str):
        a = await db.guardian_alerts.find_one({"token_hash": sha(token)})
        s = a and await db.sos_sessions.find_one({"id": a["sos_id"]})
        if not s or a["revoked"] or a["expires_at"] < now() or s["status"] != "active":
            raise HTTPException(status_code=410, detail="This tracking link has expired or the emergency has ended.")
        hist = []
        if s.get("share_location", True):
            hist = await db.location_updates.find({"sos_id": s["id"]}, {"_id": 0, "latitude": 1, "longitude": 1, "accuracy": 1, "server_ts": 1}).sort("server_ts", -1).to_list(100)
        return deep({"citizen_name": s["citizen_name"], "started_at": s["started_at"], "status": s["status"],
                     "response_status": s["response_status"], "location_sharing": s.get("share_location", True),
                     "last_location": s.get("last_location") if s.get("share_location", True) else None,
                     "history": list(reversed(hist)), "server_time": now()})

    # ---------- police ----------
    BRIEF = {"_id": 0, "events": 0, "response_history": 0}

    async def station_session(sid: str, member: dict) -> dict:
        s = await db.sos_sessions.find_one({"id": sid, "station_id": member["station"]["id"]}, {"_id": 0})
        if not s:
            raise HTTPException(status_code=404, detail="Not found")
        return s

    @r.get("/police/emergencies")
    async def police_emergencies(member: dict = Depends(c.police_only), scope: str = "active"):
        await detect_connection_loss({"station_id": member["station"]["id"]})
        q = {"station_id": member["station"]["id"], **({"status": "active"} if scope == "active" else {})}
        docs = await db.sos_sessions.find(q, BRIEF).sort("started_at", -1).to_list(200)
        counts = {x["_id"]: x["n"] for x in await db.evidence.aggregate([{"$match": {"sos_id": {"$in": [d["id"] for d in docs]}, "upload_status": "stored"}},
                                                                          {"$group": {"_id": "$sos_id", "n": {"$sum": 1}}}]).to_list(200)}
        return [{**deep(d), "evidence_count": counts.get(d["id"], 0)} for d in docs]

    @r.get("/police/emergencies/{sid}")
    async def police_emergency(sid: str, member: dict = Depends(c.police_only)):
        s = await station_session(sid, member)
        p = await db.citizen_profiles.find_one({"user_id": s["citizen_id"]}, {"_id": 0}) or {}
        locs = await db.location_updates.find({"sos_id": sid}, {"_id": 0, "citizen_id": 0}).sort("server_ts", 1).to_list(1000)
        await c.audit(member, "emergency_citizen_info_viewed", sid, uid=f"{sid}:{member['station']['id']}:viewed")
        s.pop("citizen_id", None)
        return {**deep(s), "citizen": {k: p.get(k) for k in ("full_name", "mobile", "email", "language")},
                "locations": deep(locs), "evidence": await evidence_list({"sos_id": sid}),
                "alerts_summary": [{"status": a["status"]} for a in await alerts_for(sid)]}

    @r.post("/police/emergencies/{sid}/response", dependencies=[c.rate_limit("sos_resp", 30, 60)])
    async def police_response(sid: str, body: ResponseIn, member: dict = Depends(c.police_only)):
        t, st = now(), member["station"]
        entry = {"action": body.action, "note": body.note, "by": st["name"], "at": t}
        text = f"{body.action} (recorded by {st['name']})" + (f" — {body.note}" if body.note else "")
        res = await db.sos_sessions.find_one_and_update(
            {"id": sid, "station_id": st["id"]},
            {"$set": {"response_status": body.action}, "$push": {"response_history": entry, "events": ev("response", text, "police")}})
        if not res:
            raise HTTPException(status_code=404, detail="Not found or no longer assigned to your station")
        if body.action == "Resolved":
            await db.sos_sessions.update_one({"id": sid}, {"$set": {"case_resolved": True}})
        if body.action == "Acknowledged":
            await db.sos_sessions.update_one({"id": sid, "acknowledged_at": None}, {"$set": {"acknowledged_at": t}})
        await c.audit(member, "emergency_response_" + body.action.lower().replace(" ", "_"), sid, {"from": res["response_status"]})
        if res.get("mode") != "silent":
            await c.notify(res["citizen_id"], f"Emergency update: {body.action}", f"{st['name']} recorded: {body.action}.", "/citizen/sos")
        return {"ok": True, "response_status": body.action}

    @r.get("/police/analytics")
    async def police_analytics(member: dict = Depends(c.police_only)):
        sid = member["station"]["id"]
        cats = await db.reports.aggregate([{"$match": {"station_id": sid}}, {"$group": {"_id": "$category", "n": {"$sum": 1}}}]).to_list(20)
        acked = await db.sos_sessions.find({"station_id": sid, "acknowledged_at": {"$ne": None}}, {"started_at": 1, "acknowledged_at": 1}).to_list(1000)
        secs = [(x["acknowledged_at"] - x["started_at"]).total_seconds() for x in acked]
        return {"categories": sorted([{"category": x["_id"], "count": x["n"]} for x in cats], key=lambda x: -x["count"]),
                "active_emergencies": await db.sos_sessions.count_documents({"station_id": sid, "status": "active"}),
                "total_emergencies": await db.sos_sessions.count_documents({"station_id": sid}),
                "avg_ack_seconds": round(sum(secs) / len(secs)) if secs else None, "ack_samples": len(secs)}

    @r.get("/police/reports/{rid}/evidence")
    async def police_report_evidence(rid: str, member: dict = Depends(c.police_only)):
        if not await db.reports.find_one({"id": rid, "station_id": member["station"]["id"]}):
            raise HTTPException(status_code=404, detail="Not found")
        return await evidence_list({"report_id": rid})

    @r.get("/reports/{rid}/evidence")
    async def citizen_report_evidence(rid: str, member: dict = Depends(c.citizen_only)):
        return await evidence_list({"report_id": rid, "owner_id": member["user_id"]})

    # ---------- admin ----------
    @r.get("/admin/emergencies")
    async def admin_emergencies(member: dict = Depends(c.admin_only), queue: bool = False, active: bool = False):
        await detect_connection_loss({})
        q = {**({"station_id": None} if queue else {}), **({"status": "active"} if active else {})}
        docs = await db.sos_sessions.find(q, {**BRIEF, "citizen_id": 0}).sort("started_at", -1).to_list(300)
        names = await c.station_names(d.get("station_id") for d in docs)
        return [{**deep(d), "station_name": names.get(d.get("station_id"))} for d in docs]

    @r.get("/admin/emergencies/{sid}")
    async def admin_emergency(sid: str, member: dict = Depends(c.admin_only)):
        s = await db.sos_sessions.find_one({"id": sid}, {"_id": 0, "citizen_id": 0})
        if not s:
            raise HTTPException(status_code=404, detail="Not found")
        locs = await db.location_updates.find({"sos_id": sid}, {"_id": 0, "citizen_id": 0}).sort("server_ts", 1).to_list(1000)
        await c.audit(member, "emergency_viewed", sid)
        names = await c.station_names([s.get("station_id")])
        return {**deep(s), "station_name": names.get(s.get("station_id")), "locations": deep(locs),
                "alerts": [{"status": a["status"], "error": a.get("error")} for a in await alerts_for(sid)]}

    @r.post("/admin/emergencies/{sid}/transfer")
    async def admin_emergency_transfer(sid: str, body: TransferIn, member: dict = Depends(c.admin_only)):
        s = await db.sos_sessions.find_one({"id": sid})
        st = await db.police_stations.find_one({"id": body.station_id, "status": "active"})
        if not s or not st:
            raise HTTPException(status_code=404, detail="Emergency or active station not found")
        if s.get("station_id") == st["id"]:
            raise HTTPException(status_code=400, detail="Already assigned to this station")
        res = await db.sos_sessions.update_one({"id": sid, "station_id": s.get("station_id")}, {
            "$set": {"station_id": st["id"]}, "$push": {"events": ev("transfer", f"Assigned to {st['name']} by administrator", "admin")}})
        if not res.modified_count:
            raise HTTPException(status_code=409, detail="Emergency was reassigned meanwhile. Reload and try again.")
        await c.audit(member, "emergency_transferred", sid, {"from": s.get("station_id"), "to": st["id"]})
        await c.notify(st["clerk_user_id"], "Emergency assigned to your station", f"SOS from {s['citizen_name']} was assigned to you.", f"/police/emergencies/{sid}")
        return {"ok": True, "station_name": st["name"]}

    @r.get("/admin/emergency-overview")
    async def admin_em_overview(member: dict = Depends(c.admin_only)):
        per = await db.sos_sessions.aggregate([{"$group": {"_id": "$station_id", "total": {"$sum": 1},
                                                           "active": {"$sum": {"$cond": [{"$eq": ["$status", "active"]}, 1, 0]}}}}]).to_list(500)
        names = await c.station_names(x["_id"] for x in per)
        alerts = await db.guardian_alerts.aggregate([{"$group": {"_id": "$status", "n": {"$sum": 1}}}]).to_list(10)
        return {"active": await db.sos_sessions.count_documents({"status": "active"}),
                "queue_active": await db.sos_sessions.count_documents({"status": "active", "station_id": None}),
                "total": await db.sos_sessions.count_documents({}),
                "evidence_items": await db.evidence.count_documents({}),
                "per_station": [{"station": names.get(x["_id"]) or "Unassigned queue", "total": x["total"], "active": x["active"]} for x in per],
                "guardian_alerts": {x["_id"]: x["n"] for x in alerts}}

    @r.get("/admin/integrations")
    async def admin_integrations(member: dict = Depends(c.admin_only)):
        has = lambda k: bool(os.environ.get(k))  # noqa: E731
        return {"guardian_email_provider": email_service.provider(),
                "resend": {"api_key": has("RESEND_API_KEY"), "from_email": has("RESEND_FROM_EMAIL")},
                "emergent_managed_email": has("EMERGENT_EMAIL_KEY"), "private_storage": has("EMERGENT_LLM_KEY"),
                "build2": {k: has(k) for k in ("ELEVENLABS_API_KEY", "ELEVENLABS_AGENT_ID", "GEMINI_API_KEY", "SAFE_BROWSING_API_KEY", "VIRUSTOTAL_API_KEY")}}

    @r.get("/admin/evidence-access-logs")
    async def admin_evidence_logs(member: dict = Depends(c.admin_only), limit: int = Query(200, ge=1, le=1000)):
        return deep(await db.evidence_access_logs.find({}, {"_id": 0}).sort("created_at", -1).to_list(limit))

    # ---------- notifications ----------
    @r.post("/notifications/{nid}/read")
    async def read_one(nid: str, member: dict = Depends(c.current_member)):
        await db.notifications.update_one({"id": nid, "user_id": member["user_id"]}, {"$set": {"read": True}})
        return {"ok": True}

    return r
