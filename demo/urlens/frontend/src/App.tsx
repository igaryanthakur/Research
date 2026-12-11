import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Navbar, Footer } from './components/Navigation';
import Background from './components/Background';
import Dashboard from './pages/Dashboard';
import Hero from './pages/Hero';

const App: React.FC = () => (
  <Router>
    <div className="relative flex h-screen w-full flex-col overflow-hidden font-sans text-white selection:bg-cyan-500/30">
      <Background />
      <Navbar />
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <Routes>
          <Route path="/" element={<Hero />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
    </div>
  </Router>
);

export default App;
