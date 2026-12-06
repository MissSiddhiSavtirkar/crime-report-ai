"""Transactional email: owner's own Resend account if RESEND_API_KEY + RESEND_FROM_EMAIL are set,
otherwise Emergent-managed email if provisioned. Returns real provider status; never fakes delivery."""
import ipaddress
import logging
import os
import re
from html.parser import HTMLParser
from urllib.parse import urlparse

import httpx

logger = logging.getLogger("crimereport.email")
EMAIL_BASE_URL = "https://integrations.emergentagent.com"

_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "send us your password", "enter your password below", "confirm your card number",
             "your full card number", "seed phrase", "recovery phrase", "verify your card",
             "social security number", "confirm your bank details")
_HOSTISH = re.compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", re.I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan()
    scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body:
            raise ValueError(f"Email asks the recipient for credentials: {p!r} (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue
        if not low.startswith("https://"):
            raise ValueError(f"Email links/assets must be absolute https: {url!r} (G3)")
        host = urlparse(low).hostname or ""
        if not _host_ok(host) or urlparse(low).username is not None:
            raise ValueError(f"Shortened, numeric-host or credential-bearing URL: {url!r} (G3)")
    for href, text in scan.anchors:
        real = urlparse(href.strip().lower()).hostname or ""
        if not real:
            continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(f"Anchor text {m.group(1)!r} != real link host {real!r} (G3)")


def provider() -> str:
    if os.environ.get("RESEND_API_KEY") and os.environ.get("RESEND_FROM_EMAIL"):
        return "resend"
    if os.environ.get("EMERGENT_EMAIL_KEY") and os.environ.get("EMAIL_FROM_NAME"):
        return "emergent_managed"
    return "none"


async def send_email(*, to: str, subject: str, html: str) -> dict:
    """Returns {"status": accepted|failed|unavailable, "provider", "provider_id", "error"}."""
    _assert_safe_email(subject, html)
    prov = provider()
    from_name = os.environ.get("EMAIL_FROM_NAME") or "CrimeReport-AI"
    if prov == "none":
        return {"status": "unavailable", "provider": prov, "provider_id": None, "error": "Email delivery is not configured"}
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            if prov == "resend":
                resp = await client.post("https://api.resend.com/emails", json={
                    "from": f"{from_name} <{os.environ['RESEND_FROM_EMAIL']}>", "to": [to], "subject": subject, "html": html},
                    headers={"Authorization": f"Bearer {os.environ['RESEND_API_KEY']}"})
            else:
                resp = await client.post(f"{EMAIL_BASE_URL}/api/v1/email/send", headers={"X-Email-Key": os.environ["EMERGENT_EMAIL_KEY"]},
                                         json={"to": [to], "subject": subject, "html": html, "from_name": from_name})
        if resp.status_code >= 300:
            try:
                j = resp.json()
                msg = j.get("message") or j.get("error") or resp.text
            except ValueError:
                msg = resp.text
            logger.warning("email send failed (%s %s): %s", prov, resp.status_code, msg)
            return {"status": "failed", "provider": prov, "provider_id": None, "error": str(msg)[:300]}
        return {"status": "accepted", "provider": prov, "provider_id": resp.json().get("id"), "error": None}
    except Exception as exc:
        logger.error("email send error: %s", exc)
        return {"status": "failed", "provider": prov, "provider_id": None, "error": "Network error contacting email provider"}
