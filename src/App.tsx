import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AudienceDisplay } from './pages/AudienceDisplay';
import { GuestRequestPage } from './pages/GuestRequestPage';
import { OperatorDashboard } from './pages/OperatorDashboard';
import { VersionsCheckPage } from './pages/VersionsCheckPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<OperatorDashboard />} />
        <Route path="/display" element={<AudienceDisplay />} />
        <Route path="/request" element={<GuestRequestPage />} />
        <Route path="/versions" element={<VersionsCheckPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
