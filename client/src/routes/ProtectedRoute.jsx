import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

function LoadingScreen() {
  return (
    <div className="full-screen-state">
      <div className="loader" />
      <p>Checking your session…</p>
    </div>
  );
}

export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (loading || user) return;
    const next = "/v2" + location.pathname + location.search;
    window.location.replace("/?next=" + encodeURIComponent(next));
  }, [loading, user, location]);

  if (loading || !user) return <LoadingScreen />;
  return <Outlet />;
}

export function PermissionRoute({ permission, children }) {
  const { hasPermission } = useAuth();
  if (permission && !hasPermission(permission)) {
    return <Navigate to="/forbidden" replace />;
  }
  return children;
}
