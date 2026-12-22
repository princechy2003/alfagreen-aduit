import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import { clearToken, getToken, setToken } from "./token.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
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

  const login = useCallback(async (email, password) => {
    const result = await api("/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
    if (!result.token) throw new Error("Invalid login response from server.");
    if (!result.profile) {
      throw new Error("Your login is not linked to a team role yet. Ask the Owner to add you under Team Access.");
    }
    if (result.profile.status === "suspended") {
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
      // Sign out locally even when the server is unreachable.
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
