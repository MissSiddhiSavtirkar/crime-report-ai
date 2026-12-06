import { Navigate, useSearchParams } from "react-router-dom";

export default function ShareTarget() {
  const [p] = useSearchParams();
  const q = new URLSearchParams();
  ["title", "text", "url", "shared"].forEach((k) => p.get(k) && q.set(k, p.get(k).slice(0, 4000)));
  return <Navigate to={`/citizen/cyber-shield?${q.toString()}`} replace />;
}
