import { clearSessionToken, invalidateSessionOn401 } from "./lib/sessionStore.js";
import { getSessionToken } from "./lib/sessionStore.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { jwtDecode } from "jwt-decode";

import { RequesterMobileShell, RequesterRunOverview } from "./components/requester";
import "./components/requester/RequesterDashboardPolish.css";
import { Button, Card } from "./components/ui";
import PaymentPage from "./pages/PaymentPage";
import AccountMenu from "./components/AccountMenu";
import { classifyTransientFailure } from "./lib/transientFailure.js";
import "./requester-run-form.css";
// RUN-UI-1G-CHECKPOINT-4: requester dashboard visual polish only.
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5050";

const statusLabels = {
  open: "Open",
  assigned: "Assigned",
  arrived: "Arrived",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const statusStyles = {
  open: { background: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe" },
  assigned: { background: "#fef3c7", color: "#92400e", border: "#fde68a" },
  arrived: { background: "#ecfeff", color: "#0e7490", border: "#a5f3fc" },
  in_progress: { background: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
  completed: { background: "#dcfce7", color: "#166534", border: "#86efac" },
  cancelled: { background: "#fee2e2", color: "#991b1b", border: "#fecaca" },
};

const paymentLabels = {
  pending_payment_method: "Payment method pending",
  requires_payment_method: "Payment method required",
  authorized: "Payment authorized",
  captured: "Payment captured",
  paid: "Paid",
  failed: "Payment failed",
};

function Badge({ children, tone }) {
  const style = tone || {
    background: "#f1f5f9",
    color: "#334155",
    border: "#e2e8f0",
  };

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        borderRadius: 999,
        padding: "5px 10px",
        fontSize: 12,
        fontWeight: 700,
        background: style.background,
        color: style.color,
        border: `1px solid ${style.border}`,
      }}
    >
      {children}
    </span>
  );
}

function formatDate(value) {
  if (!value) return "Not available";

  try {
    return new Date(value).toLocaleString();
  } catch {
    return "Not available";
  }
}

function formatMoney(value) {
  const amount = Number(value || 0);
  return `$${amount}`;
}

function formatSecurityStatus(value) {
  if (!value) return "Not started";

  return String(value)
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function useIsMobile(breakpoint = 760) {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth <= breakpoint;
  });

  useEffect(() => {
    const update = () => setIsMobile(window.innerWidth <= breakpoint);
    update();

    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [breakpoint]);

  return isMobile;
}

function RunTimeline({ status, variant = "light" }) {
  const steps = [
    ["open", "Requested"],
    ["assigned", "Assigned"],
    ["arrived", "Arrived"],
    ["completed", "Completed"],
  ];

  const activeIndex = Math.max(
    0,
    steps.findIndex(([key]) => key === status || (status === "in_progress" && key === "arrived"))
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginTop: 16 }}>
      {steps.map(([key, label], index) => {
        const active = index <= activeIndex || status === "completed";

        return (
          <div
            key={key}
            style={{
              height: 8,
              borderRadius: 999,
              background: active
                ? variant === "dark"
                  ? "#f8fafc"
                  : "#111827"
                : variant === "dark"
                  ? "rgba(148,163,184,0.38)"
                  : "#e5e7eb",
              position: "relative",
            }}
            title={label}
          />
        );
      })}
    </div>
  );
}

function RunCard({ run, completed = false, selected = false, onSelect }) {
  const statusTone = statusStyles[run.status] || statusStyles.open;
  const paymentText =
    paymentLabels[run.paymentStatus] ||
    (run.paymentStatus ? run.paymentStatus : "Payment not started");
  const isMobile = useIsMobile();

  return (
    <div
      onClick={onSelect}
      role={onSelect ? "button" : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={(event) => {
        if (!onSelect) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      style={{
        background: "white",
        padding: 22,
        borderRadius: 18,
        marginBottom: 18,
        boxShadow: completed
          ? "0 2px 10px rgba(15,23,42,0.04)"
          : "0 8px 24px rgba(15,23,42,0.08)",
        border: selected
          ? "2px solid #111827"
          : completed
            ? "1px solid #e5e7eb"
            : "1px solid #f1f5f9",
        cursor: onSelect ? "pointer" : "default",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 16,
          alignItems: "flex-start",
        }}
      >
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
            {run.location || "Unknown location"}
          </div>
          <div style={{ marginTop: 6, color: "#334155" }}>
            {run.item || "Run request"}
          </div>
        </div>

        <Badge tone={statusTone}>{statusLabels[run.status] || run.status}</Badge>
      </div>

      <RunTimeline status={run.status} />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
          gap: 12,
          marginTop: 18,
        }}
      >
        <div style={{ padding: 12, background: "#f8fafc", borderRadius: 12 }}>
          <div style={{ fontSize: 12, color: "var(--rf-dashboard-muted, #64748b)" }}>Payout</div>
          <div style={{ marginTop: 4, fontWeight: 800 }}>${run.payout}</div>
        </div>

        <div style={{ padding: 12, background: "#f8fafc", borderRadius: 12 }}>
          <div style={{ fontSize: 12, color: "var(--rf-dashboard-muted, #64748b)" }}>
            Assigned Runner
          </div>
          <div style={{ marginTop: 4, fontWeight: 800 }}>
            {run.assignedRunnerId ? `Runner #${run.assignedRunnerId}` : "Not assigned yet"}
          </div>
        </div>

        <div style={{ padding: 12, background: "#f8fafc", borderRadius: 12 }}>
          <div style={{ fontSize: 12, color: "var(--rf-dashboard-muted, #64748b)" }}>Payment</div>
          <div style={{ marginTop: 4, fontWeight: 800 }}>{paymentText}</div>
        </div>

        <div style={{ padding: 12, background: "#f8fafc", borderRadius: 12 }}>
          <div style={{ fontSize: 12, color: "var(--rf-dashboard-muted, #64748b)" }}>Created</div>
          <div style={{ marginTop: 4, fontWeight: 800 }}>{formatDate(run.createdAt)}</div>
        </div>
      </div>
    </div>
  );
}


function getNextStep(status) {
  if (status === "open") return "Waiting for a runner to accept this run.";
  if (status === "assigned") return "Runner assigned. Next step: runner arrival.";
  if (status === "arrived") return "Runner has arrived. Next step: completion.";
  if (status === "in_progress") return "Run is in progress.";
  if (status === "completed") return "Run completed. Review payment and history.";
  return "Monitoring run status.";
}


function SecurityProofGrid({ run }) {
  const isMobile = useIsMobile();

  const items = [
    ["Delivery PIN", run.deliveryPin || "Not generated"],
    ["Authorization", formatSecurityStatus(run.authorizationStatus)],
    ["Hold Amount", formatMoney(run.holdAmount)],
    ["Max Runner Spend", formatMoney(run.maxRunnerSpend)],
    ["Purchase Status", formatSecurityStatus(run.purchaseStatus)],
    ["Receipt Status", formatSecurityStatus(run.receiptStatus)],
    [
      "Receipt Amount",
      Number(run.receiptAmount || 0) > 0 ? formatMoney(run.receiptAmount) : "Not submitted",
    ],
    [
      "Final Amount",
      Number(run.finalAmount || 0) > 0 ? formatMoney(run.finalAmount) : "Not calculated",
    ],
    ["Receipt Proof", run.receiptImageUrl ? "Uploaded" : "Not uploaded"],
    ["Payout Status", formatSecurityStatus(run.payoutStatus)],
    ["Delivery Confirmed", formatDate(run.deliveryConfirmedAt)],
    ["Purchase Review", run.requiresManualReview ? "Required" : "Not required"],
  ];

  return (
    <div
      style={{
        marginTop: 18,
        padding: 16,
        borderRadius: 16,
        background: "rgba(255,255,255,0.07)",
        border: "1px solid rgba(255,255,255,0.12)",
      }}
    >
      <div className="run-requester-heading run-requester-heading--security run-requester-surface run-requester-surface--security"
        style={{
          color: "#bfdbfe",
          fontSize: 12,
          fontWeight: 900,
          letterSpacing: 1.3,
          marginBottom: 12,
        }}
      >
        SECURITY & PROOF
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))",
          gap: 10,
        }}
      >
        {items.map(([label, value]) => (
          <div
            key={label}
            style={{
              background: "rgba(15,23,42,0.38)",
              borderRadius: 12,
              padding: 12,
            }}
          >
            <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 800 }}>
              {label}
            </div>
            <div
              style={{
                marginTop: 5,
                color: "white",
                fontSize: label === "Delivery PIN" ? 20 : 14,
                fontWeight: 900,
                letterSpacing: label === "Delivery PIN" ? 1.8 : 0,
              }}
            >
              {value}
            </div>
              {label === "Delivery PIN" && (
                <div
                  data-run-ui-1h="requester-delivery-pin-copy"
                  style={{
                    marginTop: 8,
                    padding: "10px 12px",
                    borderRadius: 14,
                    border: "1px solid rgba(37, 99, 235, 0.18)",
                    background: "rgba(239, 246, 255, 0.86)",
                    color: "#1e3a8a",
                    fontSize: 12,
                    lineHeight: 1.5,
                  }}
                >
                  {/* RUN-UI-1H-REQUESTER-PIN-COPY */}
                  Keep this PIN private. Give it to the runner only after the delivery or task handoff is verified with the requester or recipient.
                </div>
              )}
          </div>
        ))}
      </div>
    </div>
  );
}


function RunDetailPanel({
  run,
  onClose,
  onApproveManualReview,
  approvingManualReview,
  onAuthorizeHold,
  authorizingHold,
}) {
  const isMobile = useIsMobile();

  if (!run) return null;

  const statusTone = statusStyles[run.status] || statusStyles.open;
  const paymentText =
    paymentLabels[run.paymentStatus] ||
    (run.paymentStatus ? run.paymentStatus : "Payment not started");

  return (
    <section
      style={{
        background: "#0f172a",
        color: "white",
        borderRadius: 22,
        padding: 24,
        marginBottom: 28,
        boxShadow: "0 14px 34px rgba(15,23,42,0.18)",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          justifyContent: "space-between",
          gap: 16,
          alignItems: isMobile ? "stretch" : "flex-start",
          minWidth: 0,
        }}
      >
        <div>
          <div className="run-requester-heading run-requester-heading--detail run-requester-surface run-requester-surface--detail" style={{ fontSize: 12, opacity: 0.7, fontWeight: 800, letterSpacing: 1.5 }}>
            RUN DETAIL
          </div>
          <h2 style={{ margin: "8px 0 4px", fontSize: 26 }}>
            {run.location || "Unknown location"}
          </h2>
          <p style={{ margin: 0, color: "#cbd5e1" }}>
            {run.item || "Run request"}
          </p>
        </div>

        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "center",
            flexWrap: "wrap",
            maxWidth: "100%",
            minWidth: 0,
          }}
        >
          <Badge tone={statusTone}>{statusLabels[run.status] || run.status}</Badge>
          <button
            onClick={onClose}
            style={{
              border: "1px solid rgba(255,255,255,0.2)",
              background: "rgba(255,255,255,0.08)",
              color: "white",
              borderRadius: 10,
              padding: "8px 10px",
              cursor: "pointer",
              fontWeight: 800,
            }}
          >
            Close
          </button>
        </div>
      </div>

      <div style={{ marginTop: 20 }}>
        <RunTimeline status={run.status} variant="dark" />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
          marginTop: 22,
        }}
      >
        <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 14, padding: 14 }}>
          <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 800 }}>Payout</div>
          <div style={{ marginTop: 5, fontSize: 20, fontWeight: 900 }}>${run.payout}</div>
        </div>

        <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 14, padding: 14 }}>
          <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 800 }}>Runner</div>
          <div style={{ marginTop: 5, fontSize: 18, fontWeight: 900 }}>
            {run.assignedRunnerId ? `Runner #${run.assignedRunnerId}` : "Unassigned"}
          </div>
        </div>

        <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 14, padding: 14 }}>
          <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 800 }}>Payment</div>
          <div style={{ marginTop: 5, fontSize: 16, fontWeight: 900 }}>{paymentText}</div>
        </div>

        <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 14, padding: 14 }}>
          <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 800 }}>Created</div>
          <div style={{ marginTop: 5, fontSize: 14, fontWeight: 900 }}>
            {formatDate(run.createdAt)}
          </div>
        </div>
      </div>

      <SecurityProofGrid run={run} />

      {Number(run.holdAmount || 0) > 0 && (
        <div
          style={{
            marginTop: 18,
            background: "rgba(15,23,42,0.72)",
            border: "1px solid rgba(148,163,184,0.36)",
            borderRadius: 14,
            padding: 16,
            color: "#e5e7eb",
          }}
        >
          <div className="run-requester-heading run-requester-heading--hold run-requester-surface run-requester-surface--hold" style={{ fontSize: 12, fontWeight: 900, letterSpacing: 1.2 }}>
            SECURE PAYMENT HOLD
          </div>

          <div
            style={{
              marginTop: 12,
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)",
              gap: 10,
            }}
          >
            <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 12, padding: 12 }}>
              <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 800 }}>
                Estimated Hold
              </div>
              <div style={{ marginTop: 5, fontSize: 20, fontWeight: 900 }}>
                {formatMoney(run.holdAmount)}
              </div>
            </div>

            <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 12, padding: 12 }}>
              <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 800 }}>
                Authorization
              </div>
              <div style={{ marginTop: 5, fontSize: 16, fontWeight: 900 }}>
                {formatSecurityStatus(run.authorizationStatus)}
              </div>
            </div>

            <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 12, padding: 12 }}>
              <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 800 }}>
                Payment
              </div>
              <div style={{ marginTop: 5, fontSize: 16, fontWeight: 900 }}>
                {formatSecurityStatus(run.paymentStatus || "not_authorized")}
              </div>
            </div>
          </div>

          <p style={{ marginTop: 12, marginBottom: 12, color: "#cbd5e1", lineHeight: 1.5 }}>
            Authorize the estimated amount so a runner can accept the request. You’ll only be charged according to the completed run, up to the amount you approved.
          </p>

          <button
            type="button"
            onClick={() => onAuthorizeHold?.(run.id)}
            disabled={
              authorizingHold ||
              run.authorizationStatus === "authorized"
            }
            aria-busy={authorizingHold}
            title="Authorize the estimated Secure Hold before runner dispatch."
            style={{
              border: "1px solid rgba(148,163,184,0.45)",
              background:
                run.authorizationStatus === "authorized"
                  ? "rgba(34,197,94,0.20)"
                  : authorizingHold
                    ? "rgba(148,163,184,0.18)"
                    : "#22c55e",
              color:
                run.authorizationStatus === "authorized"
                  ? "#bbf7d0"
                  : authorizingHold
                    ? "#cbd5e1"
                    : "#052e16",
              borderRadius: 10,
              padding: "10px 14px",
              cursor:
                authorizingHold ||
                run.authorizationStatus === "authorized"
                  ? "not-allowed"
                  : "pointer",
              fontWeight: 900,
            }}
          >
            {run.authorizationStatus === "authorized"
              ? "Secure Hold Authorized"
              : authorizingHold
                ? "Authorizing..."
                : "Authorize Secure Hold"}
          </button>
        </div>
      )}

      {run.requiresManualReview && (
        <div
          style={{
            marginTop: 18,
            background: "rgba(251,191,36,0.16)",
            border: "1px solid rgba(251,191,36,0.38)",
            borderRadius: 14,
            padding: 16,
            color: "#fef3c7",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: 1.2 }}>
            REVIEW PURCHASE
          </div>

          <p style={{ marginTop: 8, marginBottom: 12, color: "#fde68a" }}>
            Manual review is required before this runner can complete the run.
            Review the receipt amount, final amount, max runner spend, and proof status.
          </p>

          <button
            onClick={() => onApproveManualReview?.(run.id)}
            disabled={approvingManualReview}
            aria-busy={approvingManualReview}
            style={{
              border: "none",
              background: approvingManualReview ? "#92400e" : "#fbbf24",
              color: "#111827",
              borderRadius: 10,
              padding: "10px 14px",
              cursor: approvingManualReview ? "not-allowed" : "pointer",
              fontWeight: 900,
            }}
          >
            {approvingManualReview ? "Approving..." : "Approve purchase"}
          </button>
        </div>
      )}

      <div
        style={{
          marginTop: 18,
          background: "rgba(59,130,246,0.16)",
          border: "1px solid rgba(147,197,253,0.28)",
          borderRadius: 14,
          padding: 14,
          color: "#dbeafe",
          fontWeight: 700,
        }}
      >
        {getNextStep(run.status)}
      </div>
    </section>
  );
}


export default function Dashboard({ user, onLogout }) {
  const navigate = useNavigate();
  const token = getSessionToken();
  const isMobile = useIsMobile();

  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const historyHeadingRef = useRef(null);
  const pendingHistoryFocus = useRef(false);
  useEffect(() => {
    if (desktopMenuOpen || isMobile || !pendingHistoryFocus.current) return;
    const heading = historyHeadingRef.current;
    if (!heading) return;
    pendingHistoryFocus.current = false;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start", behavior: "instant" });
  }, [desktopMenuOpen, isMobile]);
  function openDesktopHistory() {
    pendingHistoryFocus.current = true;
    setDesktopMenuOpen(false);
  }
  const [role, setRole] = useState(null);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState(null);
  const [newRun, setNewRun] = useState({
    location: "",
    item: "",
    payout: "25",
    itemBudgetEstimate: "0",
    platformFee: "3",
    bufferAmount: "5",
    handoffRequirement: "standard",
    identityRequirement: "none",
    handoffConfirmed: false,
    handoffInstructions: "",
  });
  const [creatingRun, setCreatingRun] = useState(false);
  const creatingRunRef = useRef(false);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [approvingManualReview, setApprovingManualReview] = useState(false);
  const [authorizingHold, setAuthorizingHold] = useState(false);
  const [secureHoldConfirmation, setSecureHoldConfirmation] = useState(null);
  const approvingManualReviewRef = useRef(null);
  const authorizingHoldRef = useRef(null);

  const noticeTimer = useRef(null);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const dismissNotice = () => {
    clearTimeout(noticeTimer.current);
    setNotification(null);
  };
  const showNotice = useCallback((type, message) => {
    clearTimeout(noticeTimer.current);
    setNotification({ type, message });
    if (document.documentElement.dataset.rfKeepRunNotices !== "true") {
      noticeTimer.current = setTimeout(() => setNotification(null), type === "error" ? 4000 : 3000);
    }
  }, []);
  const showSuccess = (message) => showNotice("success", message);
  const showError = useCallback((message) => showNotice("error", message), [showNotice]);

  const fetchRuns = useCallback(async () => {
    if (!token) return;

    try {
      const response = await fetch(`${API_URL}/api/runs`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (await invalidateSessionOn401(response.status, token)) return;
      const data = await response.json();

      if (!response.ok || data.success === false) {
        const error = new Error(data.error || "Failed to load runs");
        error.response = { status: response.status };
        throw error;
      }

      setRuns(data.runs || []);
    } catch (err) {
      const failure = classifyTransientFailure(err);
      showError(failure.message);
    } finally {
      setLoading(false);
    }
  }, [token, showError]);

  useEffect(() => {
    if (!token) {
      navigate("/");
      return;
    }

    try {
      const decoded = jwtDecode(token);
      setRole(decoded.role);
      fetchRuns();
    } catch {
      void clearSessionToken().then(
        () => navigate("/")
      ).catch(() => {});

      return;
    }

    const interval = setInterval(fetchRuns, 8000);
    return () => clearInterval(interval);
  }, [fetchRuns, navigate, token]);

  const createRunSecurityPreview = useMemo(() => {
    const payout = Number(newRun.payout || 0);
    const itemBudgetEstimate = Number(newRun.itemBudgetEstimate || 0);
    const platformFee = Number(newRun.platformFee || 0);
    const bufferAmount = Number(newRun.bufferAmount || 0);

    const safePayout = Number.isFinite(payout) && payout > 0 ? payout : 0;
    const safeBudget =
      Number.isFinite(itemBudgetEstimate) && itemBudgetEstimate > 0 ? itemBudgetEstimate : 0;
    const safePlatformFee =
      Number.isFinite(platformFee) && platformFee > 0 ? platformFee : 0;
    const safeBuffer = Number.isFinite(bufferAmount) && bufferAmount > 0 ? bufferAmount : 0;

    return {
      holdAmount: safeBudget + safePayout + safePlatformFee + safeBuffer,
      maxRunnerSpend: safeBudget + safeBuffer,
    };
  }, [
    newRun.payout,
    newRun.itemBudgetEstimate,
    newRun.platformFee,
    newRun.bufferAmount,
  ]);

  const createRun = async (event) => {
    event.preventDefault();

    const location = newRun.location.trim();
    const item = newRun.item.trim();
    const payout = Number(newRun.payout);
    const itemBudgetEstimate = Number(newRun.itemBudgetEstimate || 0);
    const platformFee = Number(newRun.platformFee || 0);
    const bufferAmount = Number(newRun.bufferAmount || 0);

    if (!location || !item || !Number.isFinite(payout) || payout <= 0) {
      showError("Enter a location, item, and valid payout.");
      return;
    }

    const secureAmounts = [itemBudgetEstimate, platformFee, bufferAmount];

    if (
      secureAmounts.some((amount) => !Number.isInteger(amount) || amount < 0) ||
      itemBudgetEstimate > 5000 ||
      platformFee > 1000 ||
      bufferAmount > 1000
    ) {
      showError("Enter valid whole-dollar budget, platform fee, and buffer amounts.");
      return;
    }

    if (creatingRunRef.current) return;

    creatingRunRef.current = true;

    try {
      setCreatingRun(true);

      const response = await fetch(`${API_URL}/api/runs`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          location,
          item,
          payout,
          itemBudgetEstimate,
          platformFee,
          bufferAmount,
          handoffRequirement: newRun.handoffRequirement,
          identityRequirement: newRun.identityRequirement,
          handoffConfirmed: newRun.handoffConfirmed,
          handoffInstructions: newRun.handoffInstructions,
        }),
      });

      if (await invalidateSessionOn401(response.status, token)) return;
      const data = await response.json();

      if (!response.ok || data.success === false) {
        throw new Error(data.error || "Failed to create run");
      }

      const createdRun = data.run;

      if (!createdRun?.id) {
        throw new Error("Run was created without a canonical run identifier.");
      }

      setNewRun({
        location: "",
        item: "",
        payout: "25",
        itemBudgetEstimate: "0",
        platformFee: "3",
        bufferAmount: "5",
        handoffRequirement: "standard",
        identityRequirement: "none",
        handoffConfirmed: false,
        handoffInstructions: "",
      });

      setSelectedRunId(createdRun.id);
      showSuccess("Run created. Secure Hold authorization is required before runner dispatch.");
      await fetchRuns();
      await authorizeSecureHold(createdRun.id);
    } catch (err) {
      showError(err.message || "Failed to create run");
    } finally {
      creatingRunRef.current = false;

      setCreatingRun(false);
    }
  };

  const activeRuns = useMemo(
    () => runs.filter((run) => run.status !== "completed"),
    [runs]
  );

  const completedRuns = useMemo(
    () => runs.filter((run) => run.status === "completed"),
    [runs]
  );

  const selectedRun = useMemo(() => {
    if (selectedRunId) {
      return runs.find((run) => run.id === selectedRunId) || null;
    }

    return activeRuns[0] || completedRuns[0] || null;
  }, [runs, selectedRunId, activeRuns, completedRuns]);

  const authorizeSecureHold = async (runId) => {
    if (!runId || !token) return;
    if (authorizingHoldRef.current === runId) return;

    authorizingHoldRef.current = runId;

    try {
      setAuthorizingHold(true);

      const response = await fetch(`${API_URL}/api/runs/${runId}/authorize-hold`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (await invalidateSessionOn401(response.status, token)) return;
      const data = await response.json();

      if (!response.ok || data.success === false) {
        throw new Error(data.error || "Failed to authorize secure hold");
      }

      if (data.run) {
        setRuns((prev) =>
          prev.map((run) =>
            run.id === runId ? { ...run, ...data.run } : run
          )
        );
      }

      if (data.clientSecret) {
        setSecureHoldConfirmation({
          runId,
          clientSecret: data.clientSecret,
        });

        showSuccess("Card confirmation is required to authorize this Secure Hold.");
        return;
      }

      if (data.run?.authorizationStatus === "authorized") {
        setSecureHoldConfirmation(null);
        showSuccess("Secure Hold authorized.");
        await fetchRuns();
        return;
      }

      showError(
        data.message ||
          "Secure Hold authorization is not complete yet."
      );
    } catch (err) {
      showError(err.message || "Failed to authorize secure hold");
    } finally {
      if (authorizingHoldRef.current === runId) {
        authorizingHoldRef.current = null;
      }

      setAuthorizingHold(false);
    }
  };

  const reconcileSecureHold = async (runId) => {
    if (!runId || !token) return;
    if (authorizingHoldRef.current === runId) return;

    authorizingHoldRef.current = runId;

    try {
      setAuthorizingHold(true);

      const response = await fetch(`${API_URL}/api/runs/${runId}/authorize-hold`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (await invalidateSessionOn401(response.status, token)) return;
      const data = await response.json();

      if (!response.ok || data.success === false) {
        throw new Error(
          data.error || "Failed to reconcile secure hold authorization"
        );
      }

      const isAuthorized =
        data.run &&
        data.run.authorizationStatus === "authorized";

      if (!isAuthorized) {
        throw new Error(
          "Secure Hold confirmation succeeded, but canonical authorization is still pending."
        );
      }

      setRuns((prev) =>
        prev.map((run) =>
          run.id === runId ? { ...run, ...data.run } : run
        )
      );

      setSecureHoldConfirmation(null);
      await fetchRuns();
      showSuccess("Secure Hold authorized.");
    } catch (err) {
      showError(
        err.message ||
          "Failed to reconcile secure hold authorization"
      );
      throw err;
    } finally {
      if (authorizingHoldRef.current === runId) {
        authorizingHoldRef.current = null;
      }

      setAuthorizingHold(false);
    }
  };
  const approveManualReview = async (runId) => {
    if (!runId || !token) return;
    if (approvingManualReviewRef.current === runId) return;

    approvingManualReviewRef.current = runId;

    try {
      setApprovingManualReview(true);

      const response = await fetch(`${API_URL}/api/runs/${runId}/manual-review/approve`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (await invalidateSessionOn401(response.status, token)) return;
      const data = await response.json();

      if (!response.ok || data.success === false) {
        throw new Error(data.error || "Failed to approve manual review");
      }

      setRuns((prev) =>
        prev.map((run) =>
          run.id === runId ? { ...run, ...data.run } : run
        )
      );

      showSuccess("Manual review approved. Runner can complete this run.");
      await fetchRuns();
    } catch (err) {
      showError(err.message || "Failed to approve manual review");
    } finally {
      if (approvingManualReviewRef.current === runId) {
        approvingManualReviewRef.current = null;
      }

      setApprovingManualReview(false);
    }
  };

  const handleLogout = () => {
    if (onLogout) {
      onLogout();
      return;
    }

    void clearSessionToken().then(() => {
      localStorage.removeItem("role");
      navigate("/");
    }).catch(() => {});
  };

    // RUN-UI-1C-CHECKPOINT-4: display-only requester Command Center data.
  const requesterCommandActiveRuns = Array.isArray(activeRuns) ? activeRuns : [];
  const requesterCommandHistoryRuns = Array.isArray(completedRuns) ? completedRuns : [];
  const requesterCommandActiveRun = requesterCommandActiveRuns[0] || null;
  const requesterCommandHoldReady = Boolean(
    requesterCommandActiveRun?.authorizationStatus === "authorized"
  );
  const requesterCommandRunnerReady = Boolean(
    requesterCommandActiveRun?.runnerId ||
      requesterCommandActiveRun?.runner ||
      requesterCommandActiveRun?.acceptedAt
  );
  const requesterCommandProofReady = Boolean(
    requesterCommandActiveRun?.deliveryPin ||
      requesterCommandActiveRun?.deliveryConfirmation ||
      requesterCommandActiveRun?.receiptUrl ||
      requesterCommandActiveRun?.receiptImageUrl
  );
  const requesterCommandSteps = [
    {
      id: "created",
      title: "Run request created",
      copy: requesterCommandActiveRun
        ? "Your request is ready."
        : "Create a run to start tracking it here.",
      state: requesterCommandActiveRun ? "done" : "pending",
    },
    {
      id: "hold",
      title: "Secure hold authorization",
      copy: requesterCommandHoldReady
        ? "Funding protection is ready."
        : "Funding protection will appear here when it’s ready.",
      state: requesterCommandHoldReady ? "done" : requesterCommandActiveRun ? "active" : "pending",
    },
    {
      id: "runner",
      title: "Runner acceptance",
      copy: requesterCommandRunnerReady
        ? "A runner has accepted your request."
        : "You’ll see when a runner accepts your request.",
      state: requesterCommandRunnerReady ? "done" : requesterCommandActiveRun ? "active" : "pending",
    },
    {
      id: "proof",
      title: "Delivery proof and review",
      copy: requesterCommandProofReady
        ? "Delivery proof is available."
        : "Delivery proof and any required review will appear as the run moves forward.",
      state: requesterCommandProofReady ? "done" : requesterCommandRunnerReady ? "active" : "pending",
    },
  ];

return (
    <div className="rf-requester-dashboard"
      style={{
        padding: isMobile ? 16 : 32,
        fontFamily: "Inter, system-ui, sans-serif",
        background: "var(--rf-dashboard-canvas, #f8fafc)",
        color: "var(--rf-dashboard-ink, #0f172a)",
        minHeight: "100vh",
      }}
    >
      {secureHoldConfirmation && (
        <div
          style={{
            maxWidth: 520,
            margin: "0 auto 20px",
            background: "white",
            borderRadius: 16,
            border: "1px solid #e2e8f0",
            overflow: "hidden",
          }}
        >
          <PaymentPage
            clientSecret={secureHoldConfirmation.clientSecret}
            runId={secureHoldConfirmation.runId}
            onAuthorized={reconcileSecureHold}
            onCancel={() => setSecureHoldConfirmation(null)}
          />
        </div>
      )}
      {isMobile ? (
        <RequesterMobileShell
          activeRuns={requesterCommandActiveRuns}
          completedRuns={requesterCommandHistoryRuns}
          selectedRun={selectedRunId ? selectedRun : requesterCommandActiveRun}
          notification={notification}
          onDismissNotice={dismissNotice}
          form={{
            newRun,
            setNewRun,
            creatingRun,
            createRun,
            preview: createRunSecurityPreview,
            formatMoney,
          }}
          runDetailContent={
            <RunDetailPanel
              run={selectedRunId ? selectedRun : requesterCommandActiveRun}
              onClose={() => setSelectedRunId(null)}
              onApproveManualReview={approveManualReview}
              approvingManualReview={approvingManualReview}
              onAuthorizeHold={authorizeSecureHold}
              authorizingHold={authorizingHold}
            />
          }
          onSelectRun={setSelectedRunId}
          onAuthorizeHold={authorizeSecureHold}
          onApproveManualReview={approveManualReview}
          authorizingHold={authorizingHold}
          approvingManualReview={approvingManualReview}
          onRefresh={fetchRuns}
          onLogout={handleLogout}
          userId={user?.id}
        />
      ) : desktopMenuOpen ? (
        <div>
          <Button onClick={() => setDesktopMenuOpen(false)}>Back to dashboard</Button>
          <AccountMenu key={user?.id} role="requester" userId={user?.id} onRefresh={fetchRuns} onLogout={handleLogout} onHistory={openDesktopHistory} />
        </div>
      ) : (
        <>
      {/* RUN-UI-1C-CHECKPOINT-6: extracted requester run overview presentation. */}
      <RequesterRunOverview
        activeRun={requesterCommandActiveRun}
        activeRuns={requesterCommandActiveRuns}
        historyRuns={requesterCommandHistoryRuns}
        steps={requesterCommandSteps}
      />

      <div style={{ maxWidth: 900, margin: "0 auto", width: "100%" }}>
        <div
          style={{
            display: "flex",
            flexDirection: isMobile ? "column" : "row",
            justifyContent: "space-between",
            alignItems: isMobile ? "flex-start" : "center",
            gap: 16,
            marginBottom: 26,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 42, color: "var(--rf-dashboard-ink, #0f172a)" }}>RunForMe</h1>
            <p style={{ marginTop: 8, color: "var(--rf-dashboard-muted, #64748b)" }}>
              Requester command center {role ? `- ${role}` : ""}
            </p>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Button onClick={() => setDesktopMenuOpen(true)}>Menu</Button>
            <button
              onClick={fetchRuns}
              style={{
                padding: "10px 14px",
                borderRadius: 10,
                border: "1px solid #cbd5e1",
                background: "white",
                cursor: "pointer",
                fontWeight: 700,
              }}
            >
              Refresh
            </button>

            <button
              onClick={handleLogout}
              style={{
                padding: "10px 14px",
                borderRadius: 10,
                background: "#111827",
                color: "white",
                border: "none",
                cursor: "pointer",
                fontWeight: 700,
              }}
            >
              Logout
            </button>
          </div>
        </div>

        {notification && (
          <div
            role={notification.type === "error" ? "alert" : "status"}
            style={{
              background: notification.type === "success" ? "#dcfce7" : "#fee2e2",
              color: notification.type === "success" ? "#166534" : "#991b1b",
              padding: 14,
              borderRadius: 12,
              marginBottom: 20,
              fontWeight: 700,
            }}
          >
            {notification.message}
            <button type="button" onClick={dismissNotice} style={{ marginLeft: 12 }}>Dismiss</button>
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))",
            gap: 14,
            marginBottom: 28,
          }}
        >
          <div style={{ background: "var(--rf-dashboard-surface, white)", borderRadius: 16, padding: 18 }}>
            <div className="run-requester-heading" style={{ color: "var(--rf-dashboard-muted, #64748b)" }}>Active Runs</div>
            <div style={{ fontSize: 30, fontWeight: 900, marginTop: 6 }}>
              {activeRuns.length}
            </div>
          </div>

          <div style={{ background: "var(--rf-dashboard-surface, white)", borderRadius: 16, padding: 18 }}>
            <div style={{ color: "var(--rf-dashboard-muted, #64748b)" }}>Completed</div>
            <div style={{ fontSize: 30, fontWeight: 900, marginTop: 6 }}>
              {completedRuns.length}
            </div>
          </div>

          <div style={{ background: "var(--rf-dashboard-surface, white)", borderRadius: 16, padding: 18 }}>
            <div style={{ color: "var(--rf-dashboard-muted, #64748b)" }}>Total Payout</div>
            <div style={{ fontSize: 30, fontWeight: 900, marginTop: 6 }}>
              ${runs.reduce((sum, run) => sum + Number(run.payout || 0), 0)}
            </div>
          </div>
        </div>

        <RunDetailPanel
          run={selectedRun}
          onClose={() => setSelectedRunId(null)}
          onApproveManualReview={approveManualReview}
          approvingManualReview={approvingManualReview}
          onAuthorizeHold={authorizeSecureHold}
          authorizingHold={authorizingHold}
        />

        <Card
          as="section"
          elevated
          className="run-requester-surface run-requester-surface--create requester-run-form-card"
        >
          <div className="requester-run-form-card__header">
            <div>
              <p className="requester-run-form-card__eyebrow">New request</p>
              <h2 className="run-requester-heading requester-run-form-card__title">
                Create Run
              </h2>
              <p className="requester-run-form-card__intro">
                Tell the runner where to go, what to complete, and the approved
                spending limits for this request.
              </p>
            </div>

            <span className="requester-run-form-card__status">
              Secure hold preview included
            </span>
          </div>

          <form className="requester-run-form" onSubmit={createRun}>
            <div className="requester-run-form__field requester-run-form__field--location">
              <label className="requester-run-form__label" htmlFor="run-location">
                Location
                <span className="requester-run-form__required" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="run-location"
                className="requester-run-form__control"
                value={newRun.location}
                onChange={(event) =>
                  setNewRun((prev) => ({ ...prev, location: event.target.value }))
                }
                placeholder="Chicago Loop"
                autoComplete="street-address"
                required
              />
              <p className="requester-run-form__helper">
                Enter the pickup, store, or service location.
              </p>
            </div>

            <div className="requester-run-form__field requester-run-form__field--task">
              <label className="requester-run-form__label" htmlFor="run-item">
                Item / Task
                <span className="requester-run-form__required" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="run-item"
                className="requester-run-form__control"
                value={newRun.item}
                onChange={(event) =>
                  setNewRun((prev) => ({ ...prev, item: event.target.value }))
                }
                placeholder="Pickup documents"
                required
              />
              <p className="requester-run-form__helper">
                Describe the item to collect or task to complete.
              </p>
            </div>

            <div className="requester-run-form__field">
              <label className="requester-run-form__label" htmlFor="run-payout">
                Payout
                <span className="requester-run-form__required" aria-hidden="true">
                  *
                </span>
              </label>
              <div className="requester-run-form__money-control">
                <span aria-hidden="true">$</span>
                <input
                  id="run-payout"
                  className="requester-run-form__control requester-run-form__control--money"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={newRun.payout}
                  onChange={(event) =>
                    setNewRun((prev) => ({ ...prev, payout: event.target.value }))
                  }
                  required
                />
              </div>
              <p className="requester-run-form__helper">Runner earnings.</p>
            </div>

            <div className="requester-run-form__field">
              <label className="requester-run-form__label" htmlFor="run-item-budget">
                Item Budget
              </label>
              <div className="requester-run-form__money-control">
                <span aria-hidden="true">$</span>
                <input
                  id="run-item-budget"
                  className="requester-run-form__control requester-run-form__control--money"
                  type="number"
                  min="0"
                  max="5000"
                  step="1"
                  inputMode="numeric"
                  value={newRun.itemBudgetEstimate}
                  onChange={(event) =>
                    setNewRun((prev) => ({
                      ...prev,
                      itemBudgetEstimate: event.target.value,
                    }))
                  }
                  placeholder="0"
                />
              </div>
              <p className="requester-run-form__helper">Maximum item estimate.</p>
            </div>

            <div className="requester-run-form__field">
              <label className="requester-run-form__label" htmlFor="run-platform-fee">
                Platform Fee
              </label>
              <div className="requester-run-form__money-control">
                <span aria-hidden="true">$</span>
                <input
                  id="run-platform-fee"
                  className="requester-run-form__control requester-run-form__control--money"
                  type="number"
                  min="0"
                  max="1000"
                  step="1"
                  inputMode="numeric"
                  value={newRun.platformFee}
                  onChange={(event) =>
                    setNewRun((prev) => ({
                      ...prev,
                      platformFee: event.target.value,
                    }))
                  }
                />
              </div>
              <p className="requester-run-form__helper">Current service fee.</p>
            </div>

            <div className="requester-run-form__field">
              <label className="requester-run-form__label" htmlFor="run-buffer">
                Buffer
              </label>
              <div className="requester-run-form__money-control">
                <span aria-hidden="true">$</span>
                <input
                  id="run-buffer"
                  className="requester-run-form__control requester-run-form__control--money"
                  type="number"
                  min="0"
                  max="1000"
                  step="1"
                  inputMode="numeric"
                  value={newRun.bufferAmount}
                  onChange={(event) =>
                    setNewRun((prev) => ({
                      ...prev,
                      bufferAmount: event.target.value,
                    }))
                  }
                />
              </div>
              <p className="requester-run-form__helper">
                Extra authorized spend protection.
              </p>
            </div>

            <section className="requester-run-form__handoff">
              <details className="requester-run-form__handoff-details-shell">
                <summary className="requester-run-form__handoff-summary">
                  <div className="requester-run-form__handoff-summary-copy">
                    <span className="requester-run-form__handoff-icon" aria-hidden="true">
                      OK
                    </span>

                    <div>
                      <strong>Location handoff</strong>
                      <span>
                        {newRun.handoffRequirement === "standard"
                          ? "Standard - no special requirements"
                          : newRun.handoffRequirement ===
                              "requester_presence_required"
                            ? "You must be there"
                            : newRun.handoffRequirement === "unknown"
                              ? "Needs clarification"
                              : "Special requirement"}
                      </span>
                    </div>
                  </div>

                  <span className="requester-run-form__handoff-change">
                    Change
                  </span>
                </summary>

                <div className="requester-run-form__handoff-panel">
                  <div className="requester-run-form__handoff-intro">
                    <strong>
                      Can the runner complete the handoff on your behalf?
                    </strong>
                    <p>
                      Most errands need nothing extra. Change this only when
                      the location has a special rule.
                    </p>
                  </div>

                  <div
                    className="requester-run-form__handoff-answer-row"
                    role="group"
                    aria-label="Can the runner complete the handoff"
                  >
                    <button
                      type="button"
                      className={`requester-run-form__handoff-answer ${
                        newRun.handoffRequirement === "third_party_allowed" ||
                        newRun.handoffRequirement ===
                          "authorized_person_required"
                          ? "requester-run-form__handoff-answer--selected"
                          : ""
                      }`}
                      aria-pressed={
                        newRun.handoffRequirement === "third_party_allowed" ||
                        newRun.handoffRequirement ===
                          "authorized_person_required"
                      }
                      onClick={() =>
                        setNewRun((prev) => ({
                          ...prev,
                          handoffRequirement: "third_party_allowed",
                          identityRequirement: "none",
                          handoffConfirmed: false,
                        }))
                      }
                    >
                      Yes
                    </button>

                    <button
                      type="button"
                      className={`requester-run-form__handoff-answer ${
                        newRun.handoffRequirement ===
                        "requester_presence_required"
                          ? "requester-run-form__handoff-answer--selected"
                          : ""
                      }`}
                      aria-pressed={
                        newRun.handoffRequirement ===
                        "requester_presence_required"
                      }
                      onClick={() =>
                        setNewRun((prev) => ({
                          ...prev,
                          handoffRequirement: "requester_presence_required",
                          identityRequirement: "none",
                          handoffConfirmed: false,
                          handoffInstructions: "",
                        }))
                      }
                    >
                      No
                    </button>

                    <button
                      type="button"
                      className={`requester-run-form__handoff-answer ${
                        newRun.handoffRequirement === "unknown"
                          ? "requester-run-form__handoff-answer--selected"
                          : ""
                      }`}
                      aria-pressed={newRun.handoffRequirement === "unknown"}
                      onClick={() =>
                        setNewRun((prev) => ({
                          ...prev,
                          handoffRequirement: "unknown",
                          identityRequirement: "none",
                          handoffConfirmed: false,
                          handoffInstructions: "",
                        }))
                      }
                    >
                      I'm not sure
                    </button>
                  </div>

                  {(newRun.handoffRequirement === "third_party_allowed" ||
                    newRun.handoffRequirement ===
                      "authorized_person_required") && (
                    <div className="requester-run-form__handoff-followup">
                      <label
                        className="requester-run-form__label"
                        htmlFor="run-identity-requirement"
                      >
                        Will the location ask the runner for anything?
                      </label>

                      <select
                        id="run-identity-requirement"
                        className="requester-run-form__control"
                        value={
                          newRun.handoffRequirement ===
                          "authorized_person_required"
                            ? "authorized_person_required"
                            : newRun.identityRequirement
                        }
                        onChange={(event) => {
                          const requirement = event.target.value;

                          if (
                            requirement === "authorized_person_required"
                          ) {
                            setNewRun((prev) => ({
                              ...prev,
                              handoffRequirement:
                                "authorized_person_required",
                              identityRequirement: "name_match",
                              handoffConfirmed: false,
                            }));
                            return;
                          }

                          setNewRun((prev) => ({
                            ...prev,
                            handoffRequirement: "third_party_allowed",
                            identityRequirement: requirement,
                            handoffConfirmed: false,
                          }));
                        }}
                      >
                        <option value="none">Nothing extra</option>
                        <option value="authorized_person_required">
                          Runner must be named or authorized
                        </option>
                        <option value="physical_id_required">
                          Runner must show photo ID
                        </option>
                        <option value="organization_credential_required">
                          Organization credential required
                        </option>
                        <option value="other">
                          Another requirement
                        </option>
                      </select>

                      {(newRun.handoffRequirement ===
                        "authorized_person_required" ||
                        newRun.identityRequirement ===
                          "physical_id_required" ||
                        newRun.identityRequirement ===
                          "organization_credential_required" ||
                        newRun.identityRequirement === "other") && (
                        <>
                          <p className="requester-run-form__security-note">
                            Do not enter ID numbers, passwords, barcodes, or
                            private credentials. RUNFORME only needs to know
                            what the location requires.
                          </p>

                          <label className="requester-run-form__confirmation">
                            <input
                              type="checkbox"
                              checked={newRun.handoffConfirmed}
                              onChange={(event) =>
                                setNewRun((prev) => ({
                                  ...prev,
                                  handoffConfirmed: event.target.checked,
                                }))
                              }
                            />
                            <span>
                              I confirmed the runner can complete this errand
                              under the location's rules.
                            </span>
                          </label>
                        </>
                      )}

                      <details className="requester-run-form__handoff-notes">
                        <summary>Add helpful location instructions</summary>

                        <label
                          className="requester-run-form__label"
                          htmlFor="run-handoff-instructions"
                        >
                          Location instructions
                        </label>

                        <textarea
                          id="run-handoff-instructions"
                          className="requester-run-form__control requester-run-form__textarea"
                          rows="3"
                          maxLength={500}
                          value={newRun.handoffInstructions}
                          onChange={(event) =>
                            setNewRun((prev) => ({
                              ...prev,
                              handoffInstructions: event.target.value,
                            }))
                          }
                          placeholder="Example: Use the east service desk."
                        />

                        <div className="requester-run-form__instruction-meta">
                          <span>Optional</span>
                          <span>
                            {newRun.handoffInstructions.length}/500
                          </span>
                        </div>
                      </details>
                    </div>
                  )}

                  {newRun.handoffRequirement ===
                    "requester_presence_required" && (
                    <div
                      className="requester-run-form__handoff-warning"
                      role="status"
                    >
                      This location requires you personally. RUNFORME will keep
                      this errand from runners.
                    </div>
                  )}

                  {newRun.handoffRequirement === "unknown" && (
                    <div
                      className="requester-run-form__handoff-warning"
                      role="status"
                    >
                      Check the location's rule first. Dispatch stays paused
                      until eligibility is known.
                    </div>
                  )}

                  {newRun.handoffRequirement !== "standard" && (
                    <button
                      type="button"
                      className="requester-run-form__handoff-reset"
                      onClick={() =>
                        setNewRun((prev) => ({
                          ...prev,
                          handoffRequirement: "standard",
                          identityRequirement: "none",
                          handoffConfirmed: false,
                          handoffInstructions: "",
                        }))
                      }
                    >
                      Reset to standard
                    </button>
                  )}
                </div>
              </details>
            </section>

            <div className="requester-run-form__action">
              <Button
                type="submit"
                size="lg"
                fullWidth
                disabled={creatingRun}
                aria-disabled={creatingRun}
                aria-busy={creatingRun}
              >
                {creatingRun ? "Creating..." : "Create Run"}
              </Button>
              <p className="requester-run-form__action-copy">
                Required fields are marked with an asterisk.
              </p>
            </div>
          </form>

          <div className="requester-run-form-preview" aria-live="polite">
            <div className="requester-run-form-preview__heading">
              <div>
                <p className="requester-run-form-preview__eyebrow">
                  Funding protection
                </p>
                <h3>Secure hold preview</h3>
              </div>
              <span>Authorization estimate</span>
            </div>

            <div className="requester-run-form-preview__metrics">
              <div>
                <p>Estimated hold</p>
                <strong>
                  {formatMoney(createRunSecurityPreview.holdAmount)}
                </strong>
              </div>
              <div>
                <p>Max runner spend</p>
                <strong>
                  {formatMoney(createRunSecurityPreview.maxRunnerSpend)}
                </strong>
              </div>
            </div>

            <p className="requester-run-form-preview__copy">
              Item budget, payout, platform fee, and buffer are used to protect
              requester funds and trigger receipt review when runner spending is
              above the approved amount.
            </p>
          </div>
        </Card>


        <section style={{ marginBottom: 34 }}>
          <h2 style={{ fontSize: 22, marginBottom: 14, color: "var(--rf-dashboard-ink, #0f172a)" }}>
            Active Runs
          </h2>

          {loading ? (
            <p role="status">Loading...</p>
          ) : activeRuns.length === 0 ? (
            <div
              style={{
                background: "white",
                borderRadius: 18,
                padding: 24,
                color: "#64748b",
              }}
            >
              No active runs.
            </div>
          ) : (
            activeRuns.map((run) => (
              <RunCard
                key={run.id}
                run={run}
                selected={selectedRun?.id === run.id}
                onSelect={() => setSelectedRunId(run.id)}
              />
            ))
          )}
        </section>

        <section className="run-requester-surface run-requester-surface--completed">
          <h2 ref={historyHeadingRef} tabIndex={-1} className="run-requester-heading" style={{ fontSize: 22, marginBottom: 14, color: "var(--rf-dashboard-ink, #0f172a)" }}>
            Completed Runs
          </h2>

          {completedRuns.length === 0 ? (
            <div
              style={{
                background: "white",
                borderRadius: 18,
                padding: 24,
                color: "#64748b",
              }}
            >
              No completed runs yet.
            </div>
          ) : (
            completedRuns.map((run) => (
              <RunCard
                key={run.id}
                run={run}
                completed
                selected={selectedRun?.id === run.id}
                onSelect={() => setSelectedRunId(run.id)}
              />
            ))
          )}
        </section>
      </div>
        </>
      )}
    </div>
  );
}

