import { LocationProvider, Route, Router } from 'preact-iso';
import { useEffect, useState } from 'preact/hooks';
import { AdminAccounts } from './pages/admin/admin-accounts';
import { AdminHome } from './pages/admin/admin-home';
import { AdminImages } from './pages/admin/admin-images';
import { AdminReports } from './pages/admin/admin-reports';
import { AdminWords } from './pages/admin/admin-words';
import { ArchivePage } from './pages/archive-page';
import { GatePage } from './pages/gate-page';
import { LoginPage } from './pages/login-page';
import { PasswordPage } from './pages/password-page';
import { WallPage } from './pages/wall-page';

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
    <LocationProvider>
      <Router>
        <Route path="/" component={WallPage} />
        <Route path="/luu-tru" component={ArchivePage} />
        <Route path="/dang-nhap" component={LoginPage} />
        <Route path="/doi-mat-khau" component={PasswordPage} />
        <Route path="/admin" component={AdminHome} />
        <Route path="/admin/anh" component={AdminImages} />
        <Route path="/admin/bao-cao" component={AdminReports} />
        <Route path="/admin/tai-khoan" component={AdminAccounts} />
        <Route path="/admin/tu-cam" component={AdminWords} />
        <Route default component={WallPage} />
      </Router>
    </LocationProvider>
  );
}
