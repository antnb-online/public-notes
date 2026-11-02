import { useEffect, useState } from 'preact/hooks';
import { APP_NAME } from './config';
import { GatePage } from './pages/gate-page';

type GateState = 'checking' | 'locked' | 'open';

export function App() {
  const [gate, setGate] = useState<GateState>('checking');

  useEffect(() => {
    fetch('/api/health')
      .then((res) => setGate(res.status === 401 ? 'locked' : 'open'))
      .catch(() => setGate('open'));
  }, []);

  if (gate === 'checking') return null;
  if (gate === 'locked') return <GatePage onUnlocked={() => setGate('open')} />;

  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p>Xin chào!</p>
    </main>
  );
}
