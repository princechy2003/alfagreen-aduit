import { useEffect, useRef, useState } from "react";
import brandMark from "../assets/brand-mark.svg";
import { NavLink, Outlet, useLocation } from "react-router-dom";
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
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const moreButton = useRef(null);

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

  const flatItems = visibleGroups
    .flatMap((group) => group.items)
    .sort((a, b) => (a.mobile ?? 99) - (b.mobile ?? 99));
  const primaryItems = flatItems.slice(0, 4);
  const moreItems = flatItems.slice(4);

  function closeSheet() {
    setSheetOpen(false);
    moreButton.current?.focus();
  }

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event) => {
      if (event.key === "Escape") {
        setSheetOpen(false);
        moreButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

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
          <img className="brand-mark small" src={brandMark} alt="" aria-hidden="true" />
          <div>
            <strong>Alfa Green</strong>
            <span>EV Showroom ERP</span>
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
              {group.secondary ? <details open={group.items.some(item=>location.pathname===item.path)||undefined}><summary className="nav-label">{group.label}</summary>{group.items.map(item=><NavLink key={item.path} to={item.path} className={({isActive})=>"nav-link "+(isActive?"active":"")} onClick={()=>setMenuOpen(false)}>{item.label}</NavLink>)}</details> : <>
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
              ))}</>}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <a href={LEGACY_APP_URL} target="_blank" rel="noreferrer">Legacy ERP backup</a>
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
            <img className="topbar-brand-mark" src={brandMark} alt="" aria-hidden="true" />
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

      <nav className="mobile-tabbar" aria-label="Main navigation">
        {primaryItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === "/"}
            className={({ isActive }) => `tabbar-item ${isActive ? "active" : ""}`}
          >
            {item.label}
          </NavLink>
        ))}
        <button
          ref={moreButton}
          type="button"
          className="tabbar-item tabbar-more"
          aria-expanded={sheetOpen}
          aria-controls="moreSheet"
          onClick={() => setSheetOpen(true)}
        >
          More
        </button>
      </nav>

      {sheetOpen && (
        <div className="more-sheet" id="moreSheet" role="dialog" aria-modal="true" aria-label="More pages">
          <button type="button" className="more-sheet-backdrop" aria-label="Close menu" onClick={closeSheet} />
          <div className="more-sheet-panel">
            <div className="more-sheet-head">
              <strong>More</strong>
              <button type="button" className="more-sheet-close" aria-label="Close menu" onClick={closeSheet}>
                Close
              </button>
            </div>
            <nav className="more-sheet-links" aria-label="More pages">
              {moreItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/"}
                  className={({ isActive }) => `more-sheet-link ${isActive ? "active" : ""}`}
                  onClick={closeSheet}
                >
                  {item.label}
                </NavLink>
              ))}
              <a className="more-sheet-link" href={LEGACY_APP_URL} target="_blank" rel="noreferrer">
                Legacy ERP backup
              </a>
              <button type="button" className="btn btn-outline btn-block more-sheet-logout" onClick={handleLogout} disabled={loggingOut}>
                {loggingOut ? "Signing out…" : "Log out"}
              </button>
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
