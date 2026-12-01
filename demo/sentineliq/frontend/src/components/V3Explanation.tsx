import React from 'react';
import { motion } from 'framer-motion';
import { Part, pct, points } from '@/lib/api';

const VISIBLE = 0.005; // effects under 0.5 points stay uncoloured (display choice only)

const RAISE = { solid: 'rgb(251,146,60)', bg: (a: number) => `rgba(251,146,60,${a})` };
const LOWER = { solid: 'rgb(56,189,248)', bg: (a: number) => `rgba(56,189,248,${a})` };

export const Legend: React.FC<{ cls: string }> = ({ cls }) => (
  <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
    <span className="flex items-center gap-2">
      <span className="h-3 w-3 rounded-sm" style={{ background: RAISE.solid }} />
      raises the {cls} score
    </span>
    <span className="flex items-center gap-2">
      <span className="h-3 w-3 rounded-sm" style={{ background: LOWER.solid }} />
      lowers the {cls} score
    </span>
    <span className="flex items-center gap-2">
      <span className="h-3 w-3 rounded-sm border-b-2 border-white bg-white/10" />
      top 3 parts
    </span>
  </div>
);

export const HighlightedUrl: React.FC<{ cleaned: string; parts: Part[] }> = ({ cleaned, parts }) => {
  const max = Math.max(...parts.map(p => Math.abs(p.effect)), 1e-9);
  const pieces: React.ReactNode[] = [];
  let pos = 0;
  parts.forEach(p => {
    if (p.start > pos) pieces.push(<span key={`g${p.index}`} className="text-zinc-500">{cleaned.slice(pos, p.start)}</span>);
    const strong = Math.abs(p.effect) >= VISIBLE;
    const tone = p.effect >= 0 ? RAISE : LOWER;
    pieces.push(
      <span
        key={p.index}
        title={`${p.text}: ${points(p.effect)} points`}
        className={`rounded px-0.5 ${p.top ? 'border-b-2 border-white' : ''}`}
        style={strong ? { background: tone.bg(0.15 + 0.6 * Math.abs(p.effect) / max), color: '#fff' } : { color: '#d4d4d8' }}
      >
        {cleaned.slice(p.start, p.end)}
      </span>
    );
    pos = p.end;
  });
  if (pos < cleaned.length) pieces.push(<span key="tail" className="text-zinc-500">{cleaned.slice(pos)}</span>);
  return <div className="font-mono text-lg leading-relaxed break-all">{pieces}</div>;
};

export const SegmentBars: React.FC<{ parts: Part[] }> = ({ parts }) => {
  const ordered = [...parts].sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  const max = Math.max(...parts.map(p => Math.abs(p.effect)), 1e-9);
  return (
    <div className="space-y-2">
      {ordered.map((p, i) => {
        const width = `${(50 * Math.abs(p.effect)) / max}%`;
        const tone = p.effect >= 0 ? RAISE : LOWER;
        return (
          <div key={p.index} className="grid grid-cols-[minmax(0,10rem)_1fr_4.5rem] items-center gap-3 text-xs">
            <span className={`truncate font-mono ${p.top ? 'text-white font-bold' : 'text-zinc-400'}`} title={p.text}>
              {p.text}
            </span>
            <div className="relative h-3 rounded-full bg-white/5">
              <div className="absolute left-1/2 top-0 h-full w-px bg-white/20" />
              <motion.div
                initial={{ width: 0 }}
                animate={{ width }}
                transition={{ duration: 0.6, delay: i * 0.04 }}
                className="absolute top-0 h-full rounded-full"
                style={{ background: tone.solid, ...(p.effect >= 0 ? { left: '50%' } : { right: '50%' }) }}
              />
            </div>
            <span className="text-right font-mono tabular-nums" style={{ color: tone.solid }}>
              {points(p.effect)}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export const ProbabilityBars: React.FC<{ probabilities: Record<string, number>; predicted: string }> = ({ probabilities, predicted }) => (
  <div className="space-y-2">
    {Object.entries(probabilities).map(([cls, p]) => (
      <div key={cls} className="grid grid-cols-[6rem_1fr_3.5rem] items-center gap-3 text-xs">
        <span className={cls === predicted ? 'font-bold text-white' : 'text-zinc-400'}>{cls}</span>
        <div className="h-2 rounded-full bg-white/5 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${100 * p}%` }}
            transition={{ duration: 0.6 }}
            className={`h-full rounded-full ${cls === predicted ? 'bg-gradient-to-r from-cyan-500 to-purple-500' : 'bg-zinc-600'}`}
          />
        </div>
        <span className="text-right font-mono tabular-nums text-zinc-300">{pct(p)}</span>
      </div>
    ))}
  </div>
);
