import { useState } from 'react';

function App() {
  const [message, setMessage] = useState('Connection not checked');
  const [checking, setChecking] = useState(false);

  async function checkConnection() {
    setChecking(true);
    setMessage('Connecting...');

    try {
      const response = await fetch('/api/health');

      if (!response.ok) {
        throw new Error(`Request failed: ${response.status}`);
      }

      const data = await response.json();

      if (
        data.status !== 'ok' ||
        data.service !== 'VISION-OS API'
      ) {
        throw new Error('Unexpected API response');
      }

      setMessage('Connected to VISION-OS API');
    } catch {
      setMessage('Connection failed. Check that the backend is running.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <main>
      <h1>VISION-OS</h1>
      <p>Frontend and backend connection check</p>

      <button
        type="button"
        onClick={checkConnection}
        disabled={checking}
      >
        {checking ? 'Connecting...' : 'Check backend connection'}
      </button>

      <p role="status">{message}</p>
    </main>
  );
}

export default App;