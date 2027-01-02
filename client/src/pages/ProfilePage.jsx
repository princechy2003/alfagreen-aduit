import { useAuth } from "../auth/AuthContext.jsx";

export default function ProfilePage() {
  const { user, profile, roleName, isOwner } = useAuth();
  const permissions = profile?.permissions || [];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">ACCOUNT</p>
          <h1>Profile</h1>
          <p className="muted">Your account details.</p>
        </div>
      </header>

      <section className="card profile-card">
        <div className="profile-row"><span>Name</span><strong>{profile?.full_name || user?.full_name || "—"}</strong></div>
        <div className="profile-row"><span>Email</span><strong>{user?.email || "—"}</strong></div>
        <div className="profile-row"><span>User ID</span><strong>{user?.id || "—"}</strong></div>
        <div className="profile-row"><span>Assigned roles</span><strong>{profile?.roles?.map(r=>r.name).join(", ") || roleName || "No role"}</strong></div>
        <div className="profile-row"><span>Branch access</span><strong>{profile?.branch_restricted ? `One branch${profile.branch_id ? ` (${profile.branch_id})` : ""}` : "All branches"}</strong></div>
        <div className="profile-row"><span>Account status</span><strong>{profile?.status || "—"}</strong></div>
        <div className="profile-row">
          <span>Permissions</span>
          <strong>{isOwner ? "All permissions (Owner)" : permissions.length ? permissions.sort().join(", ") : "None"}</strong>
        </div>
      </section>
    </div>
  );
}
