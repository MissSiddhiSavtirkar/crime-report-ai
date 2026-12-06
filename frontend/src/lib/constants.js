export const CATEGORIES = ["Theft", "Harassment", "Assault", "Robbery", "Cyber fraud", "Domestic violence", "Missing property", "Vandalism", "Other"];
export const STATUSES = ["Submitted", "Acknowledged", "Under Review", "In Progress", "Resolved", "Closed"];
export const LANGUAGES = ["English", "Hindi", "Bengali", "Marathi", "Tamil", "Telugu", "Kannada", "Malayalam", "Gujarati"];

export const STATUS_CLS = {
  Submitted: "bg-slate-100 text-slate-700",
  Acknowledged: "bg-blue-50 text-blue-700",
  "Under Review": "bg-amber-50 text-amber-700",
  "In Progress": "bg-indigo-50 text-indigo-700",
  Resolved: "bg-emerald-50 text-emerald-700",
  Closed: "bg-slate-200 text-slate-700",
};

export const ID_STATUS = {
  pending: { label: "Pending", cls: "bg-slate-100 text-slate-700" },
  matched: { label: "Details matched", cls: "bg-emerald-50 text-emerald-700" },
  mismatched: { label: "Details mismatched", cls: "bg-red-50 text-red-700" },
  manual_review: { label: "Manual review required", cls: "bg-amber-50 text-amber-700" },
};

export const HELPLINES = [
  { number: "112", label: "National Emergency Number", desc: "Police, fire and medical emergencies" },
  { number: "1930", label: "Cyber Crime Helpline", desc: "Report online financial fraud quickly" },
];

export const DISTRICT_HINT = "Your report is routed to the demo station configured for this district or area.";
