import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { guardNumberInputs } from './lib/numberInputGuards'

// Stops the mouse wheel and the arrow keys silently changing a figure on the
// payroll and employee forms. See the module for why this is global.
guardNumberInputs()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
