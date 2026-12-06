export async function reverseDistrict(lat, lng) {
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&addressdetails=1&lat=${lat}&lon=${lng}`, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error("District lookup unavailable");
  const a = (await r.json()).address || {};
  const d = a.state_district || a.county || a.city_district || a.city || a.town || "";
  return d.replace(/\s+district$/i, "").trim();
}

export const currentPosition = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(new Error("Location is not supported on this device"));
  navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), () => reject(new Error("Location permission denied or unavailable")), { enableHighAccuracy: true, timeout: 15000 });
});
