import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { OperatorGate } from './components/OperatorGate';
import { AudienceDisplay } from './pages/AudienceDisplay';
import { GuestRequestPage } from './pages/GuestRequestPage';
import { OperatorDashboard } from './pages/OperatorDashboard';
import { PerfectVersionSelector } from './pages/PerfectVersionSelector';
import { VersionsCheckPage } from './pages/VersionsCheckPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            <OperatorGate>
              <OperatorDashboard />
            </OperatorGate>
          }
        />
        <Route path="/display" element={<AudienceDisplay />} />
        <Route path="/request" element={<GuestRequestPage />} />
        <Route
          path="/versions"
          element={
            <OperatorGate>
              <VersionsCheckPage />
            </OperatorGate>
          }
        />
        <Route
          path="/perfect-versions"
          element={
            <OperatorGate>
              <PerfectVersionSelector />
            </OperatorGate>
          }
        />
        <Route path="*" element={<Navigate to="/request" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
