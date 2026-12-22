import { Link } from "react-router-dom";

export default function ForbiddenPage() {
  return (
    <div className="page">
      <section className="card placeholder-card">
        <div className="placeholder-icon">403</div>
        <h2>You do not have access to this page.</h2>
        <p className="muted">
          Your role does not include the permission for this module. Ask the Owner if you need access.
        </p>
        <Link className="btn btn-primary" to="/">Back to dashboard</Link>
      </section>
    </div>
  );
}
