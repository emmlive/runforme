import "./launch-splash.css";

export default function LaunchSplash() {
  return (
    <div
      className="rf-launch-splash"
      role="status"
      aria-label="RUNFORME is opening"
    >
      <div className="rf-launch-content">
        <img
          className="rf-launch-icon"
          src="/brand/runforme-icon.png"
          alt=""
          width="104"
          height="104"
        />

        <div
          className="rf-launch-wordmark"
          aria-hidden="true"
        >
          RUNFORME
        </div>

        <p className="rf-launch-tagline">
          Your errands. Your time.
        </p>

        <div
          className="rf-launch-accent"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
