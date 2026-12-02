import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ProjectProvider } from './lib/project';
import { ProcessingOverlay } from './components/Layout';
import Landing from './pages/Landing';
import Studio from './pages/Studio';

export default function App() {
  return (
    <ProjectProvider>
      <HashRouter>
        <ProcessingOverlay />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/studio" element={<Studio />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </ProjectProvider>
  );
}
