import { useAuth } from "../auth/AuthContext.jsx";
import { LEGACY_APP_URL } from "../navigation.js";

export default function DashboardPage() {
  const { user, profile, roleName, isOwner } = useAuth();
  const displayName = profile?.full_name || user?.full_name || user?.email;
  const permissions = profile?.permissions || [];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">OVERVIEW</p>
          <h1>Dashboard</h1>
          <p className="muted">Overview of stock, sales and inquiries.</p>
        </div>
      </header>

      <section className="welcome-banner">
        <div>
          <span className="pill">● FOUNDATION READY</span>
          <h2>Good to see you back, {displayName}.</h2>
          <p>
            Your secure workspace is ready. Sign-in, JWT session, role permissions, branch scope,
            layout, and protected routes now run in React.
          </p>
        </div>
        <div className="welcome-avatar">{displayName?.[0]?.toUpperCase() || "A"}</div>
      </section>

      <section className="stat-grid">
        <article className="stat-card">
          <span>Role</span>
          <strong>{roleName || "No role"}</strong>
          <small>{isOwner ? "Full system access" : "Permissions apply to every API call"}</small>
        </article>
        <article className="stat-card">
          <span>Branch access</span>
          <strong>{profile?.branch_restricted ? "One branch" : "All branches"}</strong>
          <small>{profile?.branch_restricted ? `Branch ID: ${profile.branch_id}` : "No branch restriction"}</small>
        </article>
        <article className="stat-card">
          <span>Permissions</span>
          <strong>{isOwner ? "All" : permissions.length}</strong>
          <small>Loaded from your role</small>
        </article>
        <article className="stat-card">
          <span>Session</span>
          <strong>Active</strong>
          <small>Token kept in memory and localStorage</small>
        </article>
      </section>

      <section className="two-col">
        <article className="card">
          <h3>Foundation stage</h3>
          <ul className="check-list">
            <li>Backend login returns token, user, and profile.</li>
            <li>Requests attach <code>Authorization: Bearer &lt;token&gt;</code>.</li>
            <li>Protected routes redirect signed-out users to login.</li>
            <li>Sidebar and routes respect role permissions.</li>
            <li>Branch-scoped access is enforced by the API.</li>
          </ul>
        </article>

        <article className="card">
          <h3>Active permissions</h3>
          {isOwner ? (
            <p className="muted">Owner role has full access to every module.</p>
          ) : permissions.length ? (
            <div className="chip-list">
              {permissions.sort().map((permission) => (
                <span className="chip" key={permission}>{permission}</span>
              ))}
            </div>
          ) : (
            <p className="muted">No module permissions are assigned to this role yet.</p>
          )}
        </article>
      </section>

      <section className="card callout-card">
        <div>
          <h3>Next migration stages</h3>
          <p className="muted">
            The current plain JavaScript app is still available for all working modules.
            Stock, sales, purchasing, finance, HR, and reports will move here in later stages.
          </p>
        </div>
        <a className="btn btn-outline" href={LEGACY_APP_URL} target="_blank" rel="noreferrer">
          Open current app
        </a>
      </section>
    </div>
  );
}
