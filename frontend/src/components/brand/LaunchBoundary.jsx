import { getSessionToken } from "../../lib/sessionStore.js";
import { useEffect, useState } from "react";
import LaunchSplash from "./LaunchSplash";

const LAUNCH_DURATION_MS = 3500;

function hasStoredSessionToken() {
  try {
    return Boolean(getSessionToken());
  } catch {
    return false;
  }
}

function shouldAnimateLaunch() {
  return (
    window.location.pathname === "/" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !hasStoredSessionToken()
  );
}

export default function LaunchBoundary({ children }) {
  const [showSplash, setShowSplash] = useState(shouldAnimateLaunch);

  useEffect(() => {
    if (!showSplash) {
      return;
    }

    const timer = window.setTimeout(() => {
      setShowSplash(false);
    }, LAUNCH_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [showSplash]);

  return (
    <>
      <div
        inert={showSplash}
        aria-hidden={showSplash ? true : undefined}
      >
        {children}
      </div>

      {showSplash ? <LaunchSplash /> : null}
    </>
  );
}
