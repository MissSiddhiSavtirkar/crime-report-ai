"""Deterministic URL risk analysis for Cyber Shield (no network access; never fetches the URL)."""
import ipaddress
import re
import unicodedata
from urllib.parse import unquote, urlparse

import idna
import tldextract

_extract = tldextract.TLDExtract(suffix_list_urls=())  # bundled Public Suffix List snapshot, offline

SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly", "shorturl.at", "rb.gy", "t.ly", "ow.ly", "buff.ly", "tiny.cc", "s.id", "v.gd"}
RISKY_TLDS = {"xyz", "top", "click", "link", "buzz", "rest", "icu", "cfd", "sbs", "monster", "work", "loan", "zip", "mov", "cam", "live", "gq", "tk", "ml", "cf", "ga"}
PHISH_WORDS = ["login", "signin", "verify", "verification", "secure", "account", "update", "kyc", "otp", "password", "bank", "wallet",
               "refund", "reward", "prize", "lottery", "cashback", "blocked", "suspend", "unlock", "confirm", "billing", "support", "gift"]

# Configurable reference list: brand key -> (display name, official registrable domains)
BRANDS = {
    "google": ("Google", {"google.com", "google.co.in", "youtube.com", "gmail.com", "goo.gl"}),
    "amazon": ("Amazon", {"amazon.com", "amazon.in", "amazon.co.uk", "amazonpay.in", "aws.amazon.com"}),
    "microsoft": ("Microsoft", {"microsoft.com", "live.com", "office.com", "outlook.com", "microsoftonline.com", "bing.com"}),
    "apple": ("Apple", {"apple.com", "icloud.com"}),
    "facebook": ("Facebook", {"facebook.com", "fb.com", "meta.com"}),
    "instagram": ("Instagram", {"instagram.com"}),
    "whatsapp": ("WhatsApp", {"whatsapp.com", "whatsapp.net", "wa.me"}),
    "paypal": ("PayPal", {"paypal.com", "paypal.me"}),
    "sbi": ("State Bank of India", {"sbi.co.in", "onlinesbi.sbi", "sbi.bank.in", "sbicard.com", "onlinesbi.com"}),
    "onlinesbi": ("State Bank of India", {"onlinesbi.sbi", "onlinesbi.com"}),
    "hdfc": ("HDFC Bank", {"hdfcbank.com", "hdfc.com", "hdfcbank.bank.in"}),
    "hdfcbank": ("HDFC Bank", {"hdfcbank.com", "hdfcbank.bank.in"}),
    "icici": ("ICICI Bank", {"icicibank.com", "icici.bank.in", "icicidirect.com"}),
    "icicibank": ("ICICI Bank", {"icicibank.com", "icici.bank.in"}),
    "phonepe": ("PhonePe", {"phonepe.com"}),
    "paytm": ("Paytm", {"paytm.com", "paytm.in", "paytmbank.com"}),
    "uidai": ("UIDAI / Aadhaar (Govt. of India)", {"uidai.gov.in"}),
    "aadhaar": ("UIDAI / Aadhaar (Govt. of India)", {"uidai.gov.in", "myaadhaar.uidai.gov.in"}),
    "incometax": ("Income Tax Department (Govt. of India)", {"incometax.gov.in"}),
    "epfo": ("EPFO (Govt. of India)", {"epfindia.gov.in"}),
    "epfindia": ("EPFO (Govt. of India)", {"epfindia.gov.in"}),
    "cybercrime": ("National Cyber Crime Portal (Govt. of India)", {"cybercrime.gov.in"}),
    "npci": ("NPCI", {"npci.org.in"}),
    "irctc": ("IRCTC", {"irctc.co.in"}),
    "digilocker": ("DigiLocker (Govt. of India)", {"digilocker.gov.in"}),
}

# Compact subset of UTS #39 confusables (Cyrillic, Greek, digits and Latin look-alikes) mapped to Latin skeletons.
CONFUSABLES = {
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "і": "i", "ј": "j", "ѕ": "s", "һ": "h", "ԁ": "d", "ԛ": "q",
    "ԝ": "w", "ӏ": "l", "к": "k", "м": "m", "н": "h", "т": "t", "в": "b", "г": "r", "п": "n", "ь": "b", "ɡ": "g", "ɑ": "a",
    "α": "a", "ο": "o", "ρ": "p", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "τ": "t", "υ": "u", "χ": "x", "γ": "y", "η": "n", "ω": "w",
    "β": "b", "μ": "u", "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g", "!": "i", "|": "l", "$": "s", "@": "a",
}
MULTI = [("rn", "m"), ("vv", "w"), ("cl", "d")]


def _script(ch: str) -> str | None:
    if not ch.isalpha():
        return None
    name = unicodedata.name(ch, "")
    for s in ("LATIN", "CYRILLIC", "GREEK", "DEVANAGARI", "ARMENIAN", "CHEROKEE"):
        if name.startswith(s):
            return s
    return "OTHER"


def skeleton(label: str) -> str:
    s = "".join(CONFUSABLES.get(ch, ch) for ch in unicodedata.normalize("NFKC", label.lower()))
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    for a, b in MULTI:
        s = s.replace(a, b)
    return s.replace("-", "")


def _lev1(a: str, b: str) -> bool:
    """True when a and b differ by exactly one edit."""
    if a == b or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        diffs = [i for i in range(len(a)) if a[i] != b[i]]
        return len(diffs) == 1 or (len(diffs) == 2 and diffs[1] == diffs[0] + 1 and a[diffs[0]] == b[diffs[1]] and a[diffs[1]] == b[diffs[0]])
    s, t = (a, b) if len(a) < len(b) else (b, a)
    return any(t[:i] + t[i + 1:] == s for i in range(len(t)))


def _add(findings, level, text):
    findings.append({"level": level, "text": text})


def analyze(raw: str) -> dict:
    u = (raw or "").strip()
    out = {"input": u[:500], "valid": False, "findings": []}
    if not u or len(u) > 2000 or re.search(r"\s", u):
        out["error"] = "This is not a valid web address."
        return out
    if not re.match(r"^[a-z][a-z0-9+.-]*://", u, re.I):
        u = "http://" + u
        out["scheme_assumed"] = True
    try:
        p = urlparse(u)
        port = p.port
    except ValueError:
        out["error"] = "The web address is malformed (invalid port or structure)."
        return out
    if p.scheme.lower() not in ("http", "https"):
        out["error"] = "Only http and https web addresses can be checked."
        return out
    host = (p.hostname or "").rstrip(".")
    if not host:
        out["error"] = "The web address has no hostname."
        return out
    f = out["findings"]
    is_ip = False
    try:
        ipaddress.ip_address(host.strip("[]"))
        is_ip = True
    except ValueError:
        pass
    ascii_host = host
    if not is_ip:
        if "%" in host:
            out["error"] = "The hostname contains encoded characters, which is not a valid domain."
            return out
        try:
            ascii_host = idna.encode(host, uts46=True, std3_rules=True).decode("ascii").lower()
            uni_host = idna.decode(ascii_host)
        except (idna.IDNAError, UnicodeError):
            out["error"] = f"Malformed hostname \"{host[:80]}\" — it contains characters that are not allowed in a domain name."
            return out
        labels = ascii_host.split(".")
        tld = labels[-1]
        if len(labels) < 2 or len(ascii_host) > 253 or any(not lb or len(lb) > 63 for lb in labels) or not (tld.isalpha() or tld.startswith("xn--")) or len(tld) < 2:
            out["error"] = f"Malformed hostname \"{host[:80]}\" — not a valid domain name."
            return out
    else:
        uni_host = host
    out.update(valid=True, url=u, scheme=p.scheme.lower(), hostname=uni_host, hostname_ascii=ascii_host)
    if out["scheme"] == "http":
        _add(f, "weak", "Not encrypted: uses http instead of https, so data can be read or changed in transit.")
    if p.username or p.password or "@" in p.netloc:
        _add(f, "strong", "Contains embedded credentials or an '@' sign, a trick that hides the real website.")
    if port and port not in (80, 443):
        _add(f, "weak", f"Uses an unusual port ({port}).")
    if is_ip:
        _add(f, "strong", "Uses a raw IP address instead of a domain name — legitimate brands rarely do this.")
        out["registrable_domain"] = host
        return out

    ext = _extract(ascii_host)
    reg = ext.top_domain_under_public_suffix if hasattr(ext, "top_domain_under_public_suffix") else ext.registered_domain
    reg = reg or ascii_host
    out["registrable_domain"] = idna.decode(reg) if reg else reg
    domain_label = ext.domain or ""
    uni_label = idna.decode(domain_label) if domain_label else ""
    sub_labels = [idna.decode(x) for x in ext.subdomain.split(".") if x] if ext.subdomain else []

    if ascii_host != uni_host or "xn--" in ascii_host:
        out["idn"] = True
        _add(f, "info", f"Internationalised domain: displayed as \"{uni_host}\", technically \"{ascii_host}\" (punycode).")
    for lb in [uni_label, *sub_labels]:
        scripts = {s for s in map(_script, lb) if s}
        if len(scripts) > 1:
            _add(f, "strong", f"Mixes alphabets ({', '.join(sorted(s.title() for s in scripts))}) in \"{lb}\" — a common look-alike (homograph) trick.")
            break

    official = {d for _, ds in BRANDS.values() for d in ds}
    if reg in official or (reg.endswith(".gov.in") or reg.endswith(".nic.in")):
        out["official_domain"] = True
    else:
        sk = skeleton(uni_label)
        tokens = [t for t in re.split(r"[-_.]", uni_label) if t]
        hit = None
        for key, (name, _) in BRANDS.items():
            if sk == key:
                hit = (name, f"\"{uni_label}\" is written to look like {name}" + (" using look-alike characters" if uni_label.lower() != key else "") + f", but {reg} is not an official {name} domain.")
            elif len(key) >= 5 and _lev1(sk, key):
                hit = (name, f"\"{uni_label}\" is one character away from {name} (possible typosquatting); {reg} is not an official {name} domain.")
            elif len(tokens) > 1 and any(skeleton(t) == key for t in tokens):
                hit = (name, f"Uses the {name} name inside an unofficial domain ({reg}).")
            elif any(skeleton(s) == key for s in sub_labels):
                hit = (name, f"Puts \"{name}\" in a sub-domain of an unrelated site ({reg}) to look official.")
            if hit:
                break
        if hit:
            out["impersonated_brand"] = hit[0]
            _add(f, "strong", hit[1])
        if uni_label.lower() != skeleton(uni_label) and any(ch.isdigit() for ch in uni_label) and hit:
            out["character_substitution"] = True

    if reg in SHORTENERS or ascii_host in SHORTENERS:
        _add(f, "weak", "Link shortener hides the real destination. Don't open it unless you trust the sender.")
    if ext.suffix.split(".")[-1] in RISKY_TLDS:
        _add(f, "weak", f"The domain ending \".{ext.suffix}\" is frequently used in scam links.")
    if len(sub_labels) >= 3:
        _add(f, "weak", "Unusually many sub-domains, which can hide the real site name.")
    path = unquote(unquote(p.path + "?" + p.query)).lower()
    if (p.path + p.query).count("%") >= 6 or re.search(r"%(2f|3a|40)", (p.path + p.query).lower()):
        _add(f, "weak", "Heavily encoded/obfuscated characters in the link.")
    if re.search(r"(https?:|//|www\.)", path):
        _add(f, "weak", "Contains another web address inside it (possible redirect).")
    words = [] if out.get("official_domain") else sorted({w for w in PHISH_WORDS if w in (ascii_host + " " + path)})
    if len(words) >= 3:
        _add(f, "strong", f"Several phishing-style words together ({', '.join(words[:5])}).")
    elif words:
        _add(f, "weak", f"Contains phishing-style word(s): {', '.join(words)}.")
    return out


def classify(a: dict, sb: dict) -> str:
    if not a["valid"]:
        return "invalid"
    if sb.get("matches"):
        return "dangerous"
    strong = sum(1 for x in a["findings"] if x["level"] == "strong")
    weak = sum(1 for x in a["findings"] if x["level"] == "weak")
    if strong or weak >= 3:
        return "suspicious"
    if weak:
        return "caution"
    return "safe" if sb.get("available") else "unavailable"
