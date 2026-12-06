import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { useAuth, useClerk } from "@clerk/react";
import { Loader2, ShieldAlert } from "lucide-react";
import { useApi, errMsg } from "@/lib/api";
import { Button } from "@/components/ui/button";

const MeCtx = createContext(null);
export const useMe = () => useContext(MeCtx);

export const FullLoader = () => (
  <div className="min-h-screen grid place-items-center bg-[#F5F7FB]" data-testid="full-loader">
    <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
  </div>
);

function MeError({ error }) {
  const { signOut } = useClerk();
  return (
    <div className="min-h-screen grid place-items-center bg-[#F5F7FB] p-6">
      <div className="bg-white rounded-2xl border p-8 max-w-md text-center" data-testid="me-error">
        <ShieldAlert className="h-10 w-10 text-red-600 mx-auto mb-3" />
        <h1 className="text-xl font-bold text-blue-950 mb-2">Access unavailable</h1>
        <p className="text-slate-600 mb-6">{error}</p>
        <Button data-testid="me-error-signout" onClick={() => signOut({ redirectUrl: "/" })}>Sign out</Button>
      </div>
    </div>
  );
}

function MeProvider() {
  const api = useApi();
  const [state, setState] = useState({ me: null, loading: true, error: null });
  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get("/me");
      setState({ me: data, loading: false, error: null });
    } catch (e) {
      setState({ me: null, loading: false, error: errMsg(e) });
    }
  }, [api]);
  useEffect(() => { refresh(); }, [refresh]);
  if (state.loading) return <FullLoader />;
  if (state.error) return <MeError error={state.error} />;
  return (
    <MeCtx.Provider value={{ me: state.me, refresh }}>
      <Outlet />
    </MeCtx.Provider>
  );
}

export function Protected() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <FullLoader />;
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  return <MeProvider />;
}

export function RoleGate({ role, needProfile = true, children }) {
  const { me } = useMe();
  if (me.role !== role) return <Navigate to="/app" replace />;
  if (role === "citizen" && needProfile && !me.profile) return <Navigate to="/onboarding" replace />;
  return children;
}

export function RoleRedirect() {
  const { me } = useMe();
  if (me.role === "admin") return <Navigate to="/admin" replace />;
  if (me.role === "police") return <Navigate to="/police" replace />;
  return <Navigate to={me.profile ? "/citizen" : "/onboarding"} replace />;
}
