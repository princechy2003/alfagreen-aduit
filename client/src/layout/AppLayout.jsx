import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { LEGACY_APP_URL, NAV_GROUPS, canOpen } from "../navigation.js";

function initials(name = "") {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "AG";
}

export default function AppLayout() {
  const { user, profile, roleName, hasPermission, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = profile?.full_name || user?.full_name || user?.email || "User";
  const today = new Date().toLocaleDateString(undefined, {
    timeZone: "Asia/Kathmandu",
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canOpen(profile,item.access)),
  })).filter((group) => group.items.length);

  async function handleLogout() {
    setLoggingOut(true);
    await logout();
    setLoggingOut(false);
  }

  const branchLabel = profile?.branch_restricted ? "Single branch access" : "All branches";

  return (
    <div className="app-shell">
      {menuOpen && <button className="sidebar-backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}

      <aside className={`sidebar ${menuOpen ? "is-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-mark small">AG</div>
          <div>
            <strong>Alfa Green</strong>
            <span>EV Showroom · V2</span>
          </div>
        </div>

        <div className="sidebar-user">
          <strong>{displayName}</strong>
          <span className="role-badge">{(profile?.roles?.map(r=>r.name).join(" · ") || roleName || "No role").toUpperCase()}</span>
          <small>{branchLabel}</small>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {visibleGroups.map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-label">{group.label}</p>
              {group.items.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/"}
                  className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
                  onClick={() => setMenuOpen(false)}
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          {canOpen(profile,"head")&&<a href={LEGACY_APP_URL} target="_blank" rel="noreferrer">Existing ERP workflows</a>}
          <button type="button" className="btn btn-ghost btn-block" onClick={handleLogout} disabled={loggingOut}>
            {loggingOut ? "Signing out…" : "Log out"}
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-toggle"
              aria-label="Open menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              ☰
            </button>
            <div>
              <p className="eyebrow">Alfa Green ERP</p>
              <strong>{today}</strong>
            </div>
          </div>
          <div className="user-chip">
            <span className="avatar">{initials(displayName)}</span>
            <div>
              <strong>{displayName}</strong>
              <small>{user?.email}</small>
            </div>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
