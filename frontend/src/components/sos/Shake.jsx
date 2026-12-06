import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

const THRESHOLD = 24;
const PEAKS = 4;
const WINDOW_MS = 1500;

export function useShakeDetector(enabled, onShake) {
  const cb = useRef(onShake);
  cb.current = onShake;
  useEffect(() => {
    if (!enabled || typeof window.DeviceMotionEvent === "undefined") return undefined;
    let peaks = [];
    const handler = (e) => {
      const a = e.accelerationIncludingGravity || e.acceleration;
      if (!a) return;
      const mag = Math.sqrt((a.x || 0) ** 2 + (a.y || 0) ** 2 + (a.z || 0) ** 2);
      const t = Date.now();
      if (mag > THRESHOLD) {
        peaks = [...peaks.filter((p) => t - p < WINDOW_MS), t];
        if (peaks.length >= PEAKS) { peaks = []; cb.current(); }
      }
    };
    window.addEventListener("devicemotion", handler);
    return () => window.removeEventListener("devicemotion", handler);
  }, [enabled]);
}

export async function requestMotionPermission() {
  const D = window.DeviceMotionEvent;
  if (!D) return "unsupported";
  if (typeof D.requestPermission === "function") {
    try { return (await D.requestPermission()) === "granted" ? "granted" : "denied"; } catch { return "denied"; }
  }
  return "granted";
}

export function ShakeCountdown({ seconds, silent, onCancel, onFire }) {
  const [left, setLeft] = useState(seconds);
  const fire = useRef(onFire);
  fire.current = onFire;
  useEffect(() => {
    if (left <= 0) { fire.current(); return undefined; }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <div className={`fixed inset-x-0 bottom-20 lg:bottom-6 z-50 mx-auto max-w-md px-4`} data-testid="shake-countdown">
      <div className={`rounded-2xl p-4 shadow-lg flex items-center justify-between gap-3 ${silent ? "bg-white border" : "bg-red-600 text-white"}`}>
        <p className="font-semibold">{silent ? `Sending alert in ${left}s` : `Shake detected — SOS in ${left}s`}</p>
        <Button variant={silent ? "outline" : "secondary"} className="h-11" onClick={onCancel} data-testid="shake-cancel">Cancel</Button>
      </div>
    </div>
  );
}
