import { useMemo, useRef } from "react";
import axios from "axios";
import { useAuth } from "@clerk/react";

export function useApi() {
  const { getToken } = useAuth();
  const ref = useRef(getToken);
  ref.current = getToken;
  return useMemo(() => {
    const inst = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api` });
    inst.interceptors.request.use(async (cfg) => {
      const t = await ref.current();
      if (t) cfg.headers.Authorization = `Bearer ${t}`;
      return cfg;
    });
    return inst;
  }, []);
}

export function errMsg(e) {
  const d = e?.response?.data?.detail;
  if (Array.isArray(d)) return d.map((x) => `${x.loc?.slice(-1)[0]}: ${x.msg.replace("Value error, ", "")}`).join("; ");
  if (typeof d === "string") return d;
  if (e?.response?.status === 429) return "Too many requests. Please wait a moment.";
  return e?.message === "Network Error" ? "Network error. Check your connection and try again." : "Something went wrong. Please try again.";
}

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");
