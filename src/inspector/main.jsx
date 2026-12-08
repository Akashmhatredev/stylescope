// Entry for the docked inspector (workspace.html): Chrome's side panel, or a
// window of its own when opened with ?tabId=.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/app.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
