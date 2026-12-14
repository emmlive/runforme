import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../api/client";
import "./AccountMenu.css";
import AccountClosureRequest from "./AccountClosureRequest";
import { defaultPreferences, preferenceKey, readPreferences } from "../lib/accountPreferences";

import { supportResources } from "../lib/supportResources";
const resources = supportResources(import.meta.env);

const INVITE_URL = "https://runforme-frontend.onrender.com";
const common = [
  ["Account", [["account", "Manage RUNFORME account"], ["privacy", "Privacy & security"], ["notifications", "Notifications"]]],
  ["General", [["accessibility", "Accessibility"], ["appearance", "Display & appearance"], ["location", "Location preferences"]]],
];
const finance = {
  requester: [["payment", "Payment methods"], ["history", "My runs & receipts"]],
  runner: [["earnings", "Earnings & payout information"], ["payout", "Payout methods"], ["tax", "Tax information"]],
};
const support = [["Refer friends", "refer"], ["Resources", "resources"], ["Help center", "help"], ["Safety center", "safety"], ["Legal & privacy", "legal"]];
const titles = Object.fromEntries([...common.flatMap(([, rows]) => rows), ...finance.requester, ...finance.runner, ...support.map(([label, id]) => [id, label])]);

export default function AccountMenu({ role, userId, onLogout, onRefresh, onHistory, onEarnings }) {
  const [page, setPage] = useState("menu");
  const key = preferenceKey(userId);
  const [preferences, setPreferences] = useState(() => {
    try { return readPreferences(key, window.localStorage); }
    catch { return { ...defaultPreferences }; }
  });
  useEffect(() => {
    function sync(event) {
      if (event.key !== null && event.key !== key) return;
      try { setPreferences(readPreferences(key, window.localStorage)); }
      catch { setPreferences({ ...defaultPreferences }); }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  const [feedback, setFeedback] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const profileLock = useRef(false);
  const [account, setAccount] = useState(null);
  const [accountState, setAccountState] = useState("idle");
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const revokeLock = useRef(false);
  const loadLock = useRef(false);
  async function loadAccount() {
    if (loadLock.current || profileLock.current) return;
    loadLock.current = true;
    setAccountState("loading");
    setAccount(null);
    try {
      const data = await apiRequest("/api/auth/account");
      if (!data?.account || data.account.id !== userId) throw new Error("Account unavailable");
      setAccount(data.account);
      setDisplayName(data.account.displayName || "");
      setAccountState("ready");
    } catch {
      setAccountState("error");
    } finally {
      loadLock.current = false;
    }
  }
  async function saveProfile(event) {
    event.preventDefault();
    if (profileLock.current || accountState !== "ready") return;
    profileLock.current = true;
    setSavingProfile(true);
    setFeedback("");
    try {
      const data = await apiRequest("/api/auth/account", { method: "PATCH", body: { displayName: displayName.trim() } });
      if (data?.account?.id !== userId || !data.account) throw new Error("Account update not confirmed");
      setAccount(data.account);
      setDisplayName(data.account.displayName || "");
      setFeedback("Account display name saved.");
    } catch {
      setFeedback("Account update could not be confirmed. Please try again.");
    } finally {
      profileLock.current = false;
      setSavingProfile(false);
    }
  }
  async function revokeAllSessions() {
    if (!confirmRevoke || revokeLock.current) return;
    revokeLock.current = true;
    setRevoking(true);
    try {
      const data = await apiRequest("/api/auth/account/revoke-sessions", { method: "POST" });
      if (!data?.revoked) throw new Error("Revocation not confirmed");
      onLogout();
    } catch {
      setFeedback("Session revocation could not be confirmed. Sign out locally or try again.");
    } finally {
      revokeLock.current = false;
      setRevoking(false);
      setConfirmRevoke(false);
    }
  }
  function navigate(next) {
    setFeedback("");
    setConfirmRevoke(false);
    setPage(next);
    if (next === "account" && !profileLock.current) void loadAccount();
  }
  function update(field, value) {
    const next = { ...preferences, [field]: value };
    setPreferences(next);
    if (key) window.dispatchEvent(new CustomEvent("runforme:preferences", { detail: { key, preferences: next } }));
    try {
      if (!key) throw new Error("No account key");
      localStorage.setItem(key, JSON.stringify(next));
      setFeedback("Saved on this device.");
    } catch {
      setFeedback("Applied for this visit; storage unavailable.");
    }
  }
  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(INVITE_URL);
      setFeedback("Invitation link copied.");
    } catch {
      setFeedback("Copy unavailable. Select and copy the link below.");
    }
  }
  const rows = (items) => items.map(([id, label]) => <button className="rf-menu-row" type="button" key={id} onClick={() => navigate(id)}><span>{label}</span><span aria-hidden="true">›</span></button>);
  const toggle = (field, label) => <label className="rf-menu-control"><span>{label}</span><input type="checkbox" checked={preferences[field]} onChange={e => update(field, e.target.checked)} /></label>;
  return (
    <section aria-label="RUNFORME account menu" className="rf-account-menu" data-theme={preferences.theme} data-large={preferences.largeText} data-contrast={preferences.contrast} data-reduced-motion={preferences.reduceMotion}>
      <header className="rf-menu-header">
        <img src="/brand/runforme-logo.png" alt="RUNFORME" />
        {page !== "menu" && <button className="rf-menu-back" type="button" onClick={() => navigate("menu")}>← Menu</button>}
        <h2>{page === "menu" ? "Menu" : titles[page] || (page === "finance" ? "Wallet" : "Settings")}</h2>
        <p>{account?.displayName ? account.displayName + " · " : ""}{role === "runner" ? "Runner" : "Requester"} account</p>
      </header>
      {page === "menu" ? <>
        <div className="rf-menu-quick">
          <button type="button" onClick={() => navigate("settings")}>Settings</button>
          <button type="button" onClick={() => navigate("finance")}>Wallet</button>
          <button type="button" onClick={() => navigate("help")}>Help</button>
        </div>
        {common.map(([label, items]) => <div className="rf-menu-group" key={label}><h3>{label}</h3>{rows(items)}</div>)}
        <div className="rf-menu-group"><h3>Finances</h3>{rows(finance[role] || finance.requester)}</div>
        <div className="rf-menu-group"><h3>Explore & support</h3>{rows(support.map(([label,id]) => [id,label]))}</div>
        <div className="rf-menu-group">
          {onRefresh && <button className="rf-menu-row" type="button" onClick={onRefresh}>Refresh runs</button>}
          <button className="rf-menu-row rf-menu-signout" type="button" onClick={onLogout}>Sign out</button>
        </div>
      </> : <div className="rf-menu-content">
        {page === "settings" && rows(common.flatMap(([, items]) => items))}
        {page === "finance" && rows(finance[role] || finance.requester)}
        {page === "account" && <>{accountState === "loading" && <p role="status">Loading account…</p>}{accountState === "error" && <><p role="alert">Unable to load your account.</p><button type="button" onClick={loadAccount}>Try again</button></>}{accountState === "ready" && account && <dl className="rf-account-details"><dt>Registered email</dt><dd>{account.email}</dd><dt>Account type</dt><dd>{account.role === "runner" ? "Runner" : "Requester"}</dd><dt>Status</dt><dd>{account.accountStatus}</dd><dt>Member since</dt><dd>{new Date(account.createdAt).toLocaleDateString()}</dd></dl>}<form className="rf-menu-profile-form" onSubmit={saveProfile}><label>Private account display name<input value={displayName} maxLength={80} autoComplete="off" disabled={accountState !== "ready" || savingProfile} onChange={e => setDisplayName(e.target.value)} /></label><button type="submit" disabled={accountState !== "ready" || savingProfile}>{savingProfile ? "Saving…" : "Save display name"}</button></form><p>Your display name is stored with your account and is not shown to other users. Leave it blank to remove it. Registered email changes require a verified account update process.</p><button type="button" onClick={() => navigate("privacy")}>Password & security</button></>}
        {page === "privacy" && <><p>Keep your password and delivery codes private. Sign out on shared devices.</p><p>Use the existing password recovery flow to reset your password and invalidate previous sessions.</p><a href="/forgot-password">Password recovery</a><button type="button" onClick={onLogout}>Sign out of this device</button><button type="button" disabled={revoking} onClick={() => setConfirmRevoke(true)}>Sign out everywhere</button>{confirmRevoke && <div role="group" aria-label="Confirm sign out everywhere"><p>This will invalidate all current sign-in sessions, including this one. You will need to sign in again.</p><button type="button" disabled={revoking} onClick={revokeAllSessions}>{revoking ? "Signing out…" : "Confirm sign out everywhere"}</button><button type="button" disabled={revoking} onClick={() => setConfirmRevoke(false)}>Cancel</button></div>}<AccountClosureRequest key={userId} /><h3>Local data</h3><p>Clearing local preferences does not close your account.</p>{resources.email && <a href={`mailto:${resources.email}?subject=Account%20closure%20request`}>Contact support about account closure</a>}<button type="button" onClick={() => { try { if (!key) throw new Error("No account key"); localStorage.removeItem(key); const defaults = { ...defaultPreferences }; setPreferences(defaults); window.dispatchEvent(new CustomEvent("runforme:preferences", { detail: { key, preferences: defaults } }));  setFeedback("Menu preferences cleared on this device. Your account and run history have not been deleted."); } catch { setFeedback("Unable to clear saved preferences on this device."); } }}>Clear saved Menu preferences</button></>}
        {page === "notifications" && <><h3>Run updates</h3><p>In-app run status updates are part of the current service. Account security and recovery messages cannot be disabled from this Menu.</p>{role === "requester" && <><h3>Notice duration</h3>{toggle("keepRunNotices", "Keep new run notices until dismissed")}<p>Applies to new requester notices on this device. Errors and important run updates are always shown.</p></>}<h3>Other notifications</h3><p>No promotional, push or SMS notification controls are connected. Browser notification permissions can be reviewed in your browser settings.</p></>}
        {page === "payout" && <><p>Review existing payout account status in Earnings. This screen does not collect bank details or initiate payouts.</p>{onEarnings && <button type="button" onClick={onEarnings}>Review Earnings</button>}</>}
        {page === "appearance" && <><p>Appearance settings apply to the Menu and supported dashboard surfaces on this device. Operational panels retain their own colors.</p><label className="rf-menu-control">Theme<select value={preferences.theme} onChange={e => update("theme",e.target.value)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label></>}
        {page === "accessibility" && <><p>Reduced motion and stronger keyboard focus apply across the signed-in app. Larger text and enhanced contrast also apply in the Menu; some dashboard text uses fixed sizes.</p>{toggle("largeText","Larger text")}{toggle("contrast","Enhanced contrast")}{toggle("reduceMotion","Reduced motion")}</>}
        {page === "location" && <><p>Location access is controlled by your browser. Review site permissions in your browser settings. Turning off location may affect location-dependent features.</p>{onRefresh && <button type="button" onClick={onRefresh}>Refresh runs</button>}</>}
        {page === "history" && <><p>Review existing run details and available receipt information.</p>{onHistory && <button type="button" onClick={onHistory}>Open My Runs</button>}</>}
        {page === "payment" && <p>Payment details are handled by the existing secure checkout when available. Saved payment method management is not available here. Never enter card details in Menu or support messages.</p>}
        {page === "earnings" && <><p>Review earnings and payout status in the existing Earnings area. This Menu does not initiate any financial transactions.</p>{onEarnings && <button type="button" onClick={onEarnings}>Open Earnings</button>}</>}
        {page === "tax" && <p>Tax document availability depends on eligibility and the payment provider. Do not submit tax identifiers or banking details here. Consult a qualified tax professional for personal tax questions.</p>}
        {page === "refer" && <><p>Share RUNFORME with friends. No referral reward is promised.</p><label>Invitation link<input readOnly value={INVITE_URL} onFocus={e => e.target.select()} /></label><button type="button" onClick={copyInvite}>Copy invitation link</button></>}
        {page === "resources" && <><h3>Getting started</h3><p>Use Home to review your current run. Check run details and status before confirming completion.</p><button type="button" onClick={() => navigate("safety")}>Safety guidelines</button></>}
        {page === "help" && <><h3>Can't access your account?</h3><p>Use password recovery for your registered email.</p><a href="/forgot-password">Password recovery</a><h3>Run status not updating?</h3><p>Check your connection and refresh your runs.</p>{onRefresh && <button type="button" onClick={onRefresh}>Refresh runs</button>}{resources.email ? <a href={`mailto:${resources.email}`}>Email support</a> : <p>A dedicated support contact has not yet been configured.</p>}</>}
        {page === "safety" && <><p>Use only authorized tasks. Keep personal credentials and delivery codes private, and confirm handoff before completion. Do not proceed with an unsafe task. For immediate danger, contact local emergency services.</p></>}
        {page === "legal" && <>{resources.privacy ? <a href={resources.privacy} target="_blank" rel="noopener noreferrer">Privacy policy</a> : <p>Privacy policy link not configured.</p>}{resources.terms ? <a href={resources.terms} target="_blank" rel="noopener noreferrer">Terms of service</a> : <p>Terms of service link not configured.</p>}</>}
        {feedback && <p role="status">{feedback}</p>}
      </div>}
    </section>
  );
}
