import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DossiersIndexPage } from './features/dossiers/DossiersIndexPage';
import { FounderDossierPage } from './features/dossiers/FounderDossierPage';
import { FounderMatchesPage } from './features/founders/FounderMatchesPage';
import { IdentityLabPage } from './features/identity/IdentityLabPage';
import { LetterRoomPage } from './features/letters/LetterRoomPage';
import { LettersIndexPage } from './features/letters/LettersIndexPage';
import { RelationshipLogPage } from './features/relationships/RelationshipLogPage';
import { SignalFieldPage } from './features/signal-field/SignalFieldPage';
import { WelcomePage } from './features/welcome/WelcomePage';
import { WorkspaceProvider } from './hooks/useWorkspace';
import { WorkspaceLayout } from './layouts/WorkspaceLayout';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<WorkspaceLayout />}>
        <Route path="/" element={<WelcomePage />} />
        <Route path="/identity" element={<IdentityLabPage />} />
        <Route path="/field" element={<SignalFieldPage />} />
        <Route path="/founders" element={<FounderMatchesPage />} />
        <Route path="/dossiers" element={<DossiersIndexPage />} />
        <Route path="/founders/:id" element={<FounderDossierPage />} />
        <Route path="/letters" element={<LettersIndexPage />} />
        <Route path="/letters/:id" element={<LetterRoomPage />} />
        <Route path="/log" element={<RelationshipLogPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <WorkspaceProvider>
        <AppRoutes />
      </WorkspaceProvider>
    </BrowserRouter>
  );
}
