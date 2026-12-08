// Entry for the floating inspector (panel.html), shown by the content script
// in a frame over the page being inspected.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/app.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
