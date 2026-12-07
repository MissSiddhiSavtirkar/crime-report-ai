# CrimeReport-AI — PRD

## Original problem statement
"CrimeReport-AI — Phase 1: Core Foundation" (full brief in the first chat message): consent-driven citizen safety platform (Prevent / Protect / Report / Respond). Phase 1 only: landing page, 3 roles (citizen self-registers; police stations created only by admin; admin via secure server-side setup), citizen registration + local OCR synthetic-ID matching, emergency preferences, citizen dashboard (SOS + Guardian AI as planned placeholders), crime reporting with review, idempotency and CR-YYYY-NNNNNN references, district/jurisdiction station routing with unassigned admin queue, police command center (stats, search, filters, status updates, remarks, history, 3–5s refresh), admin panel (citizens, ID review, station CRUD/activate/reset, report transfer, audit logs), My Reports + 24h drafts (TTL), guardian contacts. No fake features, no government claims, no anonymous reporting / public map. User choices: Emergent-managed email+password login; admin = asus01132007@gmail.com (verified). Minimize credits; no paid AI; no deploy.

## Architecture
- React (CRA + Tailwind + shadcn) / FastAPI / MongoDB. Auth: Emergent-managed Clerk (`backend/clerk_auth.py`), roles in `users` collection (admin/police/citizen), enforced server-side per request.
- Police accounts: admin creates Clerk user via Clerk Backend API + `police_stations` doc; reset password via Clerk PATCH (signs out sessions); deactivation blocks all police API access.
- OCR: tesseract.js in browser; only match result stored; sample card generated client-side on canvas.
- Collections: users, citizen_profiles, police_stations, reports, report_drafts (TTL on expires_at + backend expiry filter), case_updates, emergency_contacts, notifications, audit_logs, counters.
- In-memory rate limiting on report submit, drafts, profile, ID check, station create, password reset.

## V1.1 (2026-12-06) — security patch; NOT functionally tested by agent (owner instruction)
- New ElevenLabs account: 10 client tools + prompt + first message pushed to new agent; voice set to Monika Sogam – Deep and Clear (kvQSb3naDTi3sgHwwBC1, added from library); v4 Turbo, stability 0.5, similarity 0.75, deepseek-v41-flash kept. Hindi/Marathi presets, Hinglish, timezone = manual dashboard.
- backend/url_guard.py: IDNA/UTS46 validation, tldextract (bundled PSL) registrable domain, compact UTS#39-style confusables skeleton, brand reference list, typosquat (1-edit), mixed-script, subdomain impersonation, credentials, IP, shorteners, encoding, phishing words; statuses dangerous/suspicious/caution/safe/invalid/unavailable. Used by URL, QR, message and screenshot links.
- Validation: Indian mobile ^[6-9]\d{9}$ (profile, guardians, AI tool via backend), Clean models strip whitespace, title/description must contain letters, valid time, lat/lng pairs, cyber-fraud reports may omit address/district (→ admin queue), duplicate guardian mobile 409. Station phone stays general (landline allowed).
- sw cache cr-shell-v1.1; Guardian AI ends session on page leave, friendly quota errors.

## V1.0 Final Release (2026-12-06) — implemented; NOT functionally tested by agent (owner instruction)
- Scan-to-complaint fills Description for all 5 scanners (lib/scanReport.js), AI findings marked unverified in Additional details; optional "Report with this screenshot attached" (explicit upload to Evidence Vault).
- UPI: fixed amount is informational; warnings only for malformed IDs, bait/"receive money" notes, links, invalid amounts. "Scan findings" vs "Warning signs" heading.
- Guardian AI: confirmations single-pending, 60s expiry, duplicate guardian-add guard; provider data disclosure.
- Evidence picker shows full evidence cards with preview; SOS-to-report no longer auto-attaches recordings.
- Police Emergency history with state filters; admin read-only provider availability check (/api/admin/integrations/verify); agent reset button now confirms overwrite.
- Prototype disclaimers in citizen/staff shells; README V1.0; test admin account deleted; token script no longer creates admins; httpx pinned.
- Deployment check flags (owner decisions): .gitignore excludes .env (kept for GitHub secrecy); report_drafts TTL index (kept, owner-required expiry).

## Master Build 2 (2026-12-06) — implemented; NOT functionally tested (owner tests manually)
- Guardian AI: /citizen/guardian-ai (ElevenLabs @elevenlabs/react, backend signed URL /api/guardian/session, 10 client tools calling existing authorized APIs, on-screen confirmation for submit/SOS/add guardian). Admin button "Configure Guardian AI agent" (POST /api/admin/guardian-ai/sync) creates/updates client tools + prompt + first message in the owner's agent.
- Cyber Shield (backend/cyber_ai.py, collection fraud_scans): URL (Safe Browsing + heuristics), QR/UPI (local jsQR decode, UPI parsing), message + screenshot (Gemini gemini-3-flash-preview with owner key), file hash (VirusTotal, hash computed in browser); history/delete; scan-to-report (?scan=id).
- Fixes: audio recorded as independent 15s segments (old timeslice chunks after #0 were headerless → unplayable; tiny 5-byte blobs rejected <1KB), correct ext/content type, server-confirmed backup count; police list evidence counts; safety states (unconfirmed/confirmed/resolved), connection-loss detection + guardian/station updates with dedupe flags; PIN lockout after 5 failures; Silent SOS compact panel; reverse-geocoded district (Nominatim) with confirmation; readable audit details; dialog/date-input mobile fixes; demo identity labels.
- PWA: manifest (shortcuts, POST share target), icons, sw.js (no /api caching), offline.html, install card.
- scripts/cleanup_test_accounts.py (dry-run default).

## Master Build 1 (2026-12-06) — implemented, owner to test manually (no automated tests run per owner instruction)
- Fixed 10 Phase-1 findings: session revocation (sessions_revoked_at + Clerk revoke on reset/deactivate), ambiguous routing -> queue, admin promotion after later email verification, content-fingerprinted persistent idempotency key, station-scoped atomic updates, Unicode names/districts, optimistic concurrency (expected_status, 409), keyboard-accessible admin rows, station provisioning rollback + orphan recovery, recoverable idempotent report history.
- Emergency system (backend/emergency.py): sos_sessions, location_updates, guardian_alerts (hashed 12h tokens, revoked on end), evidence (+ sos_audio chunks), evidence_access_logs, sos_credentials (PBKDF2 PIN); police emergency dashboard/actions/analytics; admin emergency queue/transfer/integration status.
- Email (backend/email_service.py): owner Resend preferred, else Emergent-managed email; statuses queued/accepted/failed/unavailable.
- Storage (backend/storage.py): Emergent private object storage via /api/evidence/{id}/file.
- Frontend: SosProvider, SosPage, SOS settings, Evidence Vault, Notifications, /track/:token, police emergency detail (Leaflet/OSM), admin Emergencies tab.

## Implemented (Phase 1, 2026-12-06)
- All Phase 1 pages/routes: /, /privacy, /help, /sign-in, /sign-up, /police/login, /admin/login, /app, /onboarding, /citizen/*, /police, /police/reports/:id, /admin.
- Backend endpoints: /api/me, /api/citizen/{profile,identity-check,identity-review,emergency-prefs}, /api/contacts, /api/reports, /api/drafts, /api/notifications, /api/police/{stats,reports,reports/:id,status,remarks}, /api/admin/{overview,citizens,stations,reports,transfer,audit-logs,users}.
- Fixed after testing: profile edit Mongo conflict; Unicode-aware district/name normalization; test accounts no longer share a known password.

## Backlog
- Master Build 2: Guardian AI (ElevenLabs), Cyber Shield (Safe Browsing, VirusTotal, Gemini), PWA.
- Possible: Resend delivery webhooks for a real 'delivered' state.
- P0: ambiguous routing (multiple stations match) → queue; existing-user admin promotion after later email verification; session revocation check for reset station credentials; guard police writes against concurrent transfer; persist idempotency key across reload; keyboard access for admin report rows; non-Latin names.
- P1: Phase 2 Emergency (SOS, live GPS, guardian alerts, evidence vault).
- P2: Phase 3 Guardian AI (ElevenLabs), Phase 4 Cyber Shield, Phase 5 PWA.

## Next tasks
- Address remaining test findings the user selects; then Phase 2.
