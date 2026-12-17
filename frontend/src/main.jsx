import { initializeSession, clearSessionToken } from "./lib/sessionStore.js";
import LaunchBoundary from './components/brand/LaunchBoundary.jsx'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'

import "./styles/tokens.css";
import "./styles/dashboardAppearance.css";
const root = createRoot(document.getElementById("root"));

function renderApp() {
  root.render(
  <StrictMode>
    <BrowserRouter>
      <LaunchBoundary>
        <App />
      </LaunchBoundary>
    </BrowserRouter>
  </StrictMode>,
)
}

root.render(<p role="status">Checking saved session...</p>);
initializeSession().then(renderApp).catch(() => {
  async function recoverSession() {
    try {
      await clearSessionToken();
      window.location.reload();
    } catch {
      root.render(
        <p role="alert">
          Secure storage remains unavailable.
          Application access is blocked.
        </p>
      );
    }
  }

  root.render(
    <div role="alert">
      <p>Unable to verify the saved session safely.</p>
      <button type="button" onClick={() => window.location.reload()}>
        Retry connection
      </button>
      <button type="button" onClick={recoverSession}>
        Clear saved session and retry
      </button>
    </div>
  );
});
