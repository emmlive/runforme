import { useRef, useState } from "react";
import { apiRequest } from "../api/client";

export default function AccountClosureRequest() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const lock = useRef(false);
  async function perform(requested) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const data = await apiRequest("/api/auth/account/closure-request", requested === undefined ? {} : { method: "POST", body: { requested } });
      const value = data?.closure?.requestedAt;
      if (value !== null && (typeof value !== "string" || !Number.isFinite(Date.parse(value)))) throw new Error("Invalid response");
      setState({ requestedAt: value });
      setConfirm(false);
    } catch {
      setState(null);
      setConfirm(false);
      setError("Request status could not be confirmed. Check status before trying again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <section className="rf-menu-closure" aria-label="Account closure request">
    <h3>Account closure</h3>
    <p>Request a review of your account and retained records. Your account remains active until closure is separately authorized.</p>
    {error && <p role="alert">{error}</p>}
    {state === null ? <button type="button" disabled={busy} onClick={() => perform()}>{busy ? "Checking…" : "Check closure status"}</button> :
      state.requestedAt ? <>
        <p role="status"><strong>Request recorded — pending review</strong></p>
        <p>Requested {new Date(state.requestedAt).toLocaleDateString()}. This is not confirmation of closure.</p>
        <button type="button" disabled={busy} onClick={() => perform(false)}>Cancel closure request</button>
      </> : <>
        <p role="status">No pending closure request.</p>
        {!confirm ? <button type="button" disabled={busy} onClick={() => setConfirm(true)}>Request account closure</button> :
          <div role="group" aria-label="Confirm closure request">
            <p>Submitting this request does not delete your account or records.</p>
            <button type="button" disabled={busy} onClick={() => perform(true)}>Confirm closure request</button>
            <button type="button" disabled={busy} onClick={() => setConfirm(false)}>Back</button>
          </div>}
      </>}
  </section>;
}
