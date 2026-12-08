export default function AuthFeedback({
  message,
  tone = "error",
}) {
  if (!message) {
    return null;
  }

  const isError = tone === "error";

  return (
    <div
      className={`rf-auth-feedback rf-auth-feedback--${isError ? "error" : "notice"}`}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
    >
      {message}
    </div>
  );
}
