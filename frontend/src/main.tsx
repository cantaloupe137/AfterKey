import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Starfield from './components/Starfield'
import FeedbackProvider from './components/Feedback'
import './index.css'
import './feedback.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Starfield />
    <FeedbackProvider><App /></FeedbackProvider>
  </StrictMode>,
)
