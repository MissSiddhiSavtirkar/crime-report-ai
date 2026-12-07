const KIND = { url: "link", qr: "QR / UPI code", message: "message", screenshot: "screenshot", file: "file / APK" };
const LABEL = { safe: "no known threats", caution: "caution (weaker warning signs)", suspicious: "suspicious", dangerous: "dangerous", invalid: "invalid web address", unknown: "unknown", unavailable: "check unavailable" };

function finding(s) {
  const r = s.result || {};
  if (s.kind === "file") {
    if (r.found === false) return "VirusTotal had no record of this file.";
    if (r.stats) return `VirusTotal: ${r.stats.malicious || 0} security engines flagged it as malicious and ${r.stats.suspicious || 0} as suspicious.`;
    return r.error || "";
  }
  if (s.kind === "qr" && r.type === "upi") return `The QR code requests a UPI payment to ${r.payee_name || "an unnamed payee"} (${r.payee_vpa || "no UPI ID"})${r.amount ? ` for ₹${r.amount}` : ""}.`;
  if (r.explanation) return r.explanation;
  if (r.safe_browsing?.matches?.length) return `Google Safe Browsing lists it as ${r.safe_browsing.matches.join(", ").toLowerCase().replace(/_/g, " ")}.`;
  const w = r.warnings || r.url_check?.warnings || [];
  return w.length ? `Warning signs: ${w.join("; ")}.` : "";
}

export function scanToReport(s) {
  const r = s.result || {};
  const kind = KIND[s.kind] || s.kind;
  const what = s.kind === "url" ? `a suspicious link (${s.summary})` : s.kind === "file" ? `a suspicious file (${r.filename || s.summary})` : s.kind === "qr" ? "a suspicious QR code" : `a suspicious ${kind}`;
  const description = [`I received ${what} and checked it with CrimeReport-AI Cyber Shield, which rated it ${LABEL[s.status] || s.status}.`, finding(s),
    "[Please add in your own words: how you received it, and whether you paid money, clicked a link or shared any details.]"].filter(Boolean).join(" ");
  const indicators = [...(r.warnings || []), ...(r.indicators || []), ...(r.url_check?.warnings || [])];
  const details = [
    "Automated Cyber Shield findings (AI/tool generated, not confirmed by the citizen):",
    `Scan type: ${kind}; result: ${LABEL[s.status] || s.status}; scanned at: ${new Date(s.created_at).toLocaleString()}`,
    s.kind !== "screenshot" ? `Item checked: ${s.summary}` : "",
    r.scam_types?.length ? `Possible scam types: ${r.scam_types.join(", ")}` : "",
    indicators.length ? `Indicators: ${indicators.join("; ")}` : "",
    r.safe_browsing ? `Google Safe Browsing: ${r.safe_browsing.available ? (r.safe_browsing.matches.join(", ") || "no match") : "unavailable"}` : "",
    r.sha256 ? `SHA-256: ${r.sha256}` : "",
    r.type === "upi" ? `UPI payee: ${r.payee_name || "-"} (${r.payee_vpa || "-"}), amount: ${r.amount || "none"}${r.note ? `, note: ${r.note}` : ""}` : "",
  ].filter(Boolean).join("\n");
  const title = { url: "Suspicious link received", qr: "Suspicious QR / UPI payment request", message: "Suspected scam message received", screenshot: "Suspected scam message (screenshot)", file: "Suspicious file / app received" }[s.kind] || "Suspected cyber fraud";
  return { category: "Cyber fraud", title, description: description.slice(0, 5000), additional_details: details.slice(0, 2000) };
}
