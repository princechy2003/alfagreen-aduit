import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import { clearToken, getToken, setToken } from "./token.js";

/** @typedef {{id:string,email?:string,full_name?:string}} User */
/** @typedef {{id:string,full_name?:string,employee_id?:string|null,role_id?:string,role?:{name:string},roles?:{id:string,name:string}[],status:string,branch_id?:string|null,branch_restricted?:boolean,permissions?:string[]}} Profile */
/** @type {import('react').Context<{user:User|null,profile:Profile|null,loading:boolean,roleName:string|null,isOwner:boolean,hasPermission:(key:string)=>boolean,login:(email:string,password:string)=>Promise<any>,logout:()=>Promise<void>}|null>} */
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(/** @type {User|null} */ (null));
  const [profile, setProfile] = useState(/** @type {Profile|null} */ (null));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      if (!getToken()) {
        setLoading(false);
        return;
      }
      try {
        const result = await api("/api/auth/me");
        if (!active) return;
        setUser(result.user);
        setProfile(result.profile);
      } catch {
        clearToken();
        if (!active) return;
        setUser(null);
        setProfile(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(()=>{
    const expired=()=>{clearToken();setUser(null);setProfile(null);};
    window.addEventListener('ag-session-expired',expired);
    return()=>window.removeEventListener('ag-session-expired',expired);
  },[]);

  const login = useCallback(async (email, password) => {
    const result = await api("/api/auth/login", {
      method: "POST",
      body: { email, password, client: "v2" },
    });
    if (!result.token) throw new Error("Invalid login response from server.");
    if (!result.profile) {
      throw new Error("Your login is not linked to a team role yet. Ask the Owner to add you under Team Access.");
    }
    if (result.profile.status !== "active") {
      throw new Error("Your account has been suspended. Contact your Owner or Admin.");
    }
    setToken(result.token);
    setUser(result.user);
    setProfile(result.profile);
    return result;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getToken()) await api("/api/auth/logout", { method: "POST", body: {} });
    } catch {
      // Sign out locally. A network failure can prevent remote revocation; the server session expires automatically.
    }
    clearToken();
    setUser(null);
    setProfile(null);
  }, []);

  const value = useMemo(() => {
    const roleName = profile?.role?.name || null;
    const permissions = profile?.permissions || [];
    const isOwner = roleName === "Owner";
    return {
      user,
      profile,
      loading,
      roleName,
      isOwner,
      hasPermission: (key) => isOwner || permissions.includes(key),
      login,
      logout,
    };
  }, [user, profile, loading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
