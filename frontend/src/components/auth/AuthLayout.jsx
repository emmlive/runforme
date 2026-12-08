import "./auth.css";

export default function AuthLayout({
  title,
  description,
  children,
  footer,
}) {
  return (
    <main className="rf-auth-shell">
      <div className="rf-auth-container">
        <header className="rf-auth-brand">
          <img
            className="rf-auth-brand__logo"
            src="/brand/runforme-logo.png"
            alt="RUNFORME"
            width="260"
          />
        </header>

        <section
          className="rf-auth-card"
          aria-labelledby="rf-auth-title"
        >
          <div className="rf-auth-heading">
            <h1 id="rf-auth-title">{title}</h1>
            {description ? <p>{description}</p> : null}
          </div>

          {children}

          {footer ? (
            <div className="rf-auth-footer">{footer}</div>
          ) : null}
        </section>

        <p className="rf-auth-trust">
          Secure account access
        </p>
      </div>
    </main>
  );
}
