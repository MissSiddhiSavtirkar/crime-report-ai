# CrimeReport-AI V1.0 — Your Intelligent Safety Companion

> **Hackathon prototype.** CrimeReport-AI is NOT an official government or police service. Police stations, dispatch and response actions are simulated demonstration records. Complaint references (e.g. `CR-2026-000001`) are **not FIR numbers**. Demo OCR identity matching does **not** authenticate government identity documents. Cyber Shield gives risk analysis, not guaranteed protection. **In an emergency call 112. For financial cyber fraud call 1930 or visit cybercrime.gov.in.**

## Four pillars
| Pillar | Module |
|---|---|
| PREVENT | Cyber Shield — link (Google Safe Browsing), QR/UPI (local decode), scam message & screenshot (Gemini), file/APK hash (VirusTotal), private history, scan-to-complaint |
| PROTECT | Emergency SOS — Normal/Silent, Shake-to-Alert, live GPS (Leaflet/OSM), guardian email alerts with expiring tracking links, consent-based audio evidence, PIN-protected stop, safety confirmation, connection-loss alerts |
| REPORT | Manual complaint form with review, idempotent submission, 24h private drafts (Mongo TTL), Evidence Vault, Guardian AI voice reporting (ElevenLabs) |
| RESPOND | Police Command Center (station-scoped cases & emergencies, remarks, status history, analytics) and Administration (stations, routing queues, transfers, audit logs, integration status) |

## Architecture
- **Frontend:** React (CRA + craco), Tailwind, shadcn/ui, lucide-react, Leaflet, jsQR, tesseract.js (local OCR), @elevenlabs/react, Clerk React. PWA: `public/manifest.json`, `public/sw.js` (never caches `/api/`), `public/offline.html`.
- **Backend:** FastAPI (`backend/server.py` core: auth/roles, profiles, reports, drafts, police, admin; `backend/emergency.py` SOS, location, guardians, evidence; `backend/cyber_ai.py` Cyber Shield + Guardian AI session; `backend/email_service.py`; `backend/storage.py` private object storage; `backend/clerk_auth.py`).
- **Database:** MongoDB — users, citizen_profiles, police_stations, reports, report_drafts (TTL), case_updates, emergency_contacts, notifications, audit_logs, counters, sos_sessions, location_updates, guardian_alerts, evidence, evidence_access_logs, sos_credentials, fraud_scans, ai_sessions.
- **Auth:** Emergent-managed Clerk (email + password). Roles stored server-side; police accounts created only by admin; admin = verified `ADMIN_EMAIL`.

## Environment variables (names only — never commit values)
Backend: `MONGO_URL`, `DB_NAME`, `CORS_ORIGINS`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `ADMIN_EMAIL`, `EMERGENT_LLM_KEY`, `EMERGENT_EMAIL_KEY`, `EMAIL_FROM_NAME`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID`, `GEMINI_API_KEY`, `SAFE_BROWSING_API_KEY`, `VIRUSTOTAL_API_KEY`.
Frontend: `REACT_APP_BACKEND_URL`.

## Setup
1. `cd backend && pip install -r requirements.txt`; `cd frontend && yarn install`.
2. Provide the variables above (Emergent Secrets panel in production).
3. Sign up with the `ADMIN_EMAIL` address and verify it → admin panel. Create police stations there.
4. Guardian AI: an ElevenLabs Conversational AI agent with the 10 client tools (`navigate_to`, `save_report_draft`, `submit_report`, `get_my_reports`, `get_report_status`, `activate_sos`, `list_guardians`, `add_guardian`, `get_emergency_history`, `get_latest_scan`). Admin → Emergencies → "Reset Guardian AI agent to app defaults" can (re)create them — this overwrites the agent prompt.
5. Resend: `RESEND_FROM_EMAIL` must be on a domain verified in Resend, otherwise Resend only delivers to the account owner's address.

## Security notes
Server-side role and ownership checks on every endpoint; station-scoped atomic updates; optimistic concurrency on status; rate limits (auth-adjacent writes, reports, SOS, scans); evidence served only through authenticated endpoints with access logs; guardian links are hashed, scoped, 12-hour, revoked when SOS ends; AI tool actions use the citizen's own session and require on-screen confirmation for submit/SOS/guardian changes; scanned content is treated as untrusted data.

## Known limitations
- Browsers stop GPS/recording when the app is closed, suspended or the device is locked; Shake-to-Alert works only while open.
- iPhone does not support PWA share targets; Android Chrome does.
- Guardian email "delivered" state is not tracked (provider acceptance only).
- VirusTotal free tier: 4 lookups/minute. Unknown hashes stay "Unknown".
- Audio recorded before V1.0 in 10-second timeslices: only the first piece of those old sessions is independently playable.
- In-memory rate limiting resets on server restart.

## Manual test checklist
See the final release report in the project chat (citizen, SOS, Guardian AI, Cyber Shield, police, admin, PWA).
