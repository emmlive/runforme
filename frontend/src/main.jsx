import LaunchBoundary from './components/brand/LaunchBoundary.jsx'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'

import "./styles/tokens.css";
import "./styles/dashboardAppearance.css";
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <LaunchBoundary>
        <App />
      </LaunchBoundary>
    </BrowserRouter>
  </StrictMode>,
)
