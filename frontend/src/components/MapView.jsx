import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export const isStale = (iso, secs = 60) => !iso || Date.now() - new Date(iso).getTime() > secs * 1000;

export function MapView({ points = [], height = 320 }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  useEffect(() => {
    map.current = L.map(el.current, { zoomControl: true }).setView([20.59, 78.96], 4);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current.remove(); };
  }, []);
  useEffect(() => {
    const g = layer.current;
    g.clearLayers();
    const ll = points.map((p) => [p.latitude, p.longitude]);
    if (!ll.length) return;
    if (ll.length > 1) L.polyline(ll, { color: "#2563EB", weight: 3, opacity: 0.6 }).addTo(g);
    const last = points[points.length - 1];
    if (last.accuracy) L.circle(ll[ll.length - 1], { radius: last.accuracy, color: "#DC2626", weight: 1, fillOpacity: 0.08 }).addTo(g);
    L.circleMarker(ll[ll.length - 1], { radius: 8, color: "#fff", weight: 2, fillColor: "#DC2626", fillOpacity: 1 }).addTo(g);
    map.current.setView(ll[ll.length - 1], Math.max(map.current.getZoom(), 15));
  }, [points]);
  return <div ref={el} style={{ height }} className="w-full rounded-xl overflow-hidden border z-0" data-testid="emergency-map" />;
}
