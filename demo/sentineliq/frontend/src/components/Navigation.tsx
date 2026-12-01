import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Globe, Home } from 'lucide-react';
import { cn } from '@/lib/utils';

const navItems = [
  { icon: Home, label: 'Overview', path: '/' },
  { icon: Globe, label: 'URL scanner', path: '/dashboard' },
];

export const Navbar: React.FC = () => (
  <nav className="sticky top-0 z-50 w-full flex-shrink-0 border-b border-white/10 bg-black/40 backdrop-blur-2xl">
    <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between px-6">
      <NavLink to="/" className="flex items-center gap-3 transition-opacity hover:opacity-80">
        <img src="/logo-mark.png" alt="" className="h-9 w-9 rounded-lg object-cover" />
        <span className="text-xl font-bold tracking-tighter">Sentinel<span className="text-cyan-400">IQ</span></span>
      </NavLink>
      <div className="flex items-center gap-1">
        {navItems.map(item => (
          <NavLink key={item.path} to={item.path} end
            className={({ isActive }) => cn(
              'group relative flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all',
              isActive ? 'text-cyan-400' : 'text-zinc-400 hover:bg-white/5 hover:text-white')}>
            {({ isActive }) => (
              <>
                <item.icon className="h-4 w-4" />
                {item.label}
                {isActive && <motion.div layoutId="active-nav-bg" className="absolute inset-0 z-[-1] rounded-lg border border-cyan-500/20 bg-cyan-500/10" />}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </div>
  </nav>
);

export const Footer: React.FC = () => {
  const [health, setHealth] = useState<{ ok: boolean; checksum: boolean } | null>(null);
  useEffect(() => {
    const poll = () => fetch('/api/v1/health').then(r => r.json())
      .then(h => setHealth({ ok: h.status === 'ok', checksum: h.model_checksum_ok }))
      .catch(() => setHealth({ ok: false, checksum: false }));
    poll();
    const t = setInterval(poll, 10000);
    return () => clearInterval(t);
  }, []);
  const up = health?.ok;
  return (
    <footer className="w-full flex-shrink-0 border-t border-white/5 bg-black/20 px-6 py-3 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between text-[10px] font-bold uppercase tracking-widest">
        <div className="flex items-center gap-2">
          <div className={`h-2 w-2 rounded-full ${up ? 'animate-pulse bg-green-500' : 'bg-rose-500'}`} />
          <span className="text-zinc-400">{health === null ? 'Checking backend…' : up ? 'V3 backend online' : 'Backend offline'}</span>
          {up && <span className="text-zinc-600">// model files {health?.checksum ? 'match freeze.json' : 'DO NOT match freeze.json'}</span>}
        </div>
        <span className="text-zinc-600">Research demo · local only · reads URL text, never opens it</span>
      </div>
    </footer>
  );
};
