import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Starfield from './components/Starfield'
import './index.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Starfield />
    <App />
  </StrictMode>,
)
