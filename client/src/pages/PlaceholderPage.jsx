import { LEGACY_APP_URL } from "../navigation.js";

export default function PlaceholderPage({ title, description }) {
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">REACT MIGRATION</p>
          <h1>{title}</h1>
          <p className="muted">{description}</p>
        </div>
      </header>

      <section className="card placeholder-card">
        <div className="placeholder-icon">→</div>
        <h2>This module moves here in a later stage.</h2>
        <p className="muted">
          The route is protected and checks your role permission. The working module is still
          available in the current app while the migration continues.
        </p>
        <a className="btn btn-primary" href={LEGACY_APP_URL} target="_blank" rel="noreferrer">
          Open current app
        </a>
      </section>
    </div>
  );
}
