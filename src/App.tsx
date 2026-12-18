import { useEffect, useState } from 'react';
import { DEMO_PROPOSAL, type SimulateResponse } from './shared/contract.js';

export function App() {
  const [statusText, setStatusText] = useState<string>('Loading simulation...');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposal: DEMO_PROPOSAL, periodWeeks: 12 }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as SimulateResponse;
      })
      .then((payload) => {
        setStatusText(`Simulated dataset ready (${payload.dataVersion})`);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setStatusText('Failed to reach simulation API');
      });
    return () => controller.abort();
  }, []);

  return (
    <main>
      <h1>Replay — Expense Policy Simulator</h1>
      <p>{statusText}</p>
    </main>
  );
}
