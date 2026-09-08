import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import AuthConnection from './features/auth/AuthConnection';

const showAuthConnection = [
  '/auth-test',
  '/auth/callback',
].includes(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {showAuthConnection ? <AuthConnection /> : <App />}
  </StrictMode>,
)
