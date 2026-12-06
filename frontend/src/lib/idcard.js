const toDMY = (iso) => {
  const [y, m, d] = (iso || "").split("-");
  return y ? `${d}/${m}/${y}` : "";
};

export const SAMPLE_PERSON = { name: "ASHA DEMO KUMAR", dob: "1995-08-15" };

export function makeSampleCard({ name, dob }) {
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 720;
  const x = c.getContext("2d");
  x.fillStyle = "#FFFFFF";
  x.fillRect(0, 0, 1200, 720);
  x.strokeStyle = "#2563EB";
  x.lineWidth = 8;
  x.strokeRect(12, 12, 1176, 696);
  x.fillStyle = "#DBEAFE";
  x.fillRect(16, 16, 1168, 110);
  x.fillStyle = "#172554";
  x.font = "bold 44px Arial";
  x.fillText("CRIMEREPORT-AI DEMO ID CARD", 60, 88);
  x.fillStyle = "#E2E8F0";
  x.fillRect(900, 190, 220, 260);
  x.fillStyle = "#94A3B8";
  x.beginPath();
  x.arc(1010, 280, 55, 0, Math.PI * 2);
  x.fill();
  x.fillRect(940, 350, 140, 90);
  x.fillStyle = "#000000";
  x.font = "bold 50px Arial";
  x.fillText(`Name: ${name.toUpperCase()}`, 60, 250);
  x.fillText(`DOB: ${toDMY(dob)}`, 60, 360);
  x.font = "bold 40px Arial";
  x.fillText("Card No: DEMO-0000-0001", 60, 460);
  x.fillStyle = "#DC2626";
  x.font = "bold 36px Arial";
  x.fillText("FICTIONAL SAMPLE - NOT A GOVERNMENT DOCUMENT", 60, 640);
  return c.toDataURL("image/png");
}

export function downloadDataUrl(url, filename) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
}

export function parseIdText(text) {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  let name = "";
  let dob = "";
  for (const l of lines) {
    const n = l.match(/(?:full\s*)?name\s*[:;\-.]?\s*(.+)$/i);
    if (n && !name) name = n[1].replace(/[^A-Za-z .'-]/g, "").replace(/\s+/g, " ").trim();
    const d = l.match(/(?:d\.?\s?o\.?\s?b|date\s*of\s*birth|birth)\s*[:;\-.]?\s*(.+)$/i);
    if (d && !dob) dob = d[1].trim();
  }
  if (!dob) {
    const m = text.match(/\b\d{1,2}\s*[/\-.]\s*\d{1,2}\s*[/\-.]\s*\d{4}\b/);
    if (m) dob = m[0];
  }
  return { name, dob };
}
