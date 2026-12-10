import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, ChevronDown, Cpu, FileText, Globe, History, Lock, Mail,
  Search, ShieldAlert, ShieldCheck, Terminal, UserX,
} from 'lucide-react';
import CyberRiskOrb from '@/components/CyberRiskOrb';
import { HighlightedUrl, Legend, ProbabilityBars, SegmentBars } from '@/components/V3Explanation';
import { Analysis, Examples, ModelCard, analyzeUrl, getExamples, getModelCard, pct } from '@/lib/api';

const NOT_IN_DEMO = [
  { icon: Mail, label: 'Phishing text' },
  { icon: Terminal, label: 'Prompt injection' },
  { icon: UserX, label: 'Login anomaly' },
  { icon: FileText, label: 'Email guard' },
];

const VERDICT_STYLE: Record<string, { text: string; ring: string; icon: React.ElementType; title: string }> = {
  MALICIOUS: { text: 'text-rose-400', ring: 'border-rose-500/40 bg-rose-500/5', icon: ShieldAlert, title: 'Malicious' },
  BENIGN: { text: 'text-emerald-400', ring: 'border-emerald-500/40 bg-emerald-500/5', icon: ShieldCheck, title: 'Benign' },
};

const CLASS_TITLE: Record<string, string> = {
  benign: 'Benign',
  phishing: 'Phishing',
  malware: 'Malware',
  defacement: 'Defacement',
};

const Panel: React.FC<{ title: string; icon?: React.ElementType; children: React.ReactNode; right?: React.ReactNode }> = ({ title, icon: Icon, children, right }) => (
  <section className="rounded-3xl border border-white/10 bg-black/40 p-6 backdrop-blur-xl">
    <div className="mb-4 flex items-center justify-between gap-4">
      <h3 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.25em] text-cyan-400">
        {Icon && <Icon className="h-4 w-4" />}
        {title}
      </h3>
      {right}
    </div>
    {children}
  </section>
);

const Sidebar: React.FC<{ card: ModelCard | null }> = ({ card }) => (
  <aside className="hidden w-72 flex-shrink-0 flex-col border-r border-white/5 bg-black/40 backdrop-blur-xl lg:flex">
    <div className="flex items-center gap-3 p-6">
      <img src="/logo-mark.png" alt="" className="h-10 w-10 rounded-xl object-cover" />
      <div>
        <span className="block text-lg font-black leading-tight tracking-tighter">Sentinel<span className="text-cyan-400">IQ</span></span>
        <span className="text-[9px] font-black uppercase tracking-widest text-zinc-500">V3 URL research demo</span>
      </div>
    </div>

    <nav className="space-y-1 px-4">
      <div className="flex items-center gap-3 rounded-xl border border-cyan-500/20 bg-cyan-500/10 px-4 py-3 text-sm font-bold uppercase tracking-widest text-cyan-400">
        <Globe className="h-5 w-5" /> URL scanner
      </div>
      {NOT_IN_DEMO.map(item => (
        <div key={item.label} title="Not part of this research demo" className="flex cursor-not-allowed items-center gap-3 rounded-xl px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-zinc-600">
          <item.icon className="h-4 w-4" />
          <span className="flex-1">{item.label}</span>
          <Lock className="h-3 w-3" />
        </div>
      ))}
      <p className="px-4 pt-1 text-[10px] leading-snug text-zinc-600">
        Locked engines come from the hackathon version and are not part of this research demo.
      </p>
    </nav>

    <div className="mt-auto space-y-3 p-4">
      <div className="space-y-2 rounded-2xl border border-white/5 bg-black/40 p-4">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-zinc-400">
          <Cpu className="h-3.5 w-3.5 text-cyan-400" /> Model in use
        </div>
        {card ? (
          <>
            <p className="text-[11px] leading-snug text-zinc-300">{card.name}</p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-lg bg-white/5 px-2 py-1.5">
                <div className="text-[9px] uppercase tracking-wider text-zinc-500">Test accuracy</div>
                <div className="font-mono text-sm font-bold text-white">{(100 * card.test_accuracy).toFixed(2)}%</div>
              </div>
              <div className="rounded-lg bg-white/5 px-2 py-1.5">
                <div className="text-[9px] uppercase tracking-wider text-zinc-500">Macro-F1</div>
                <div className="font-mono text-sm font-bold text-white">{(100 * card.test_macro_f1).toFixed(2)}%</div>
              </div>
            </div>
            <div className="space-y-1 pt-1">
              {Object.entries(card.f1_by_class).map(([c, f]) => (
                <div key={c} className="flex justify-between text-[10px] text-zinc-400">
                  <span>F1 {c}</span><span className="font-mono">{(100 * f).toFixed(2)}%</span>
                </div>
              ))}
            </div>
            <div className={`flex items-center gap-1.5 pt-1 text-[10px] font-bold ${card.checksum_ok ? 'text-emerald-400' : 'text-rose-400'}`}>
              <Lock className="h-3 w-3" />
              {card.checksum_ok ? 'Frozen V3 files, checksum verified' : 'Model files differ from the frozen V3'}
            </div>
          </>
        ) : (
          <p className="text-[11px] text-zinc-500">Waiting for the backend...</p>
        )}
      </div>
    </div>
  </aside>
);

const Dashboard: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [url, setUrl] = useState(params.get('url') ?? '');
  const [result, setResult] = useState<Analysis | null>(null);
  const [history, setHistory] = useState<Analysis[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [examples, setExamples] = useState<Examples | null>(null);
  const [card, setCard] = useState<ModelCard | null>(null);

  useEffect(() => {
    getExamples().then(setExamples).catch(() => setError('Backend not reachable on port 8000. Start it first (see demo/README.md).'));
    getModelCard().then(setCard).catch(() => undefined);
  }, []);

  const run = async (target: string) => {
    if (!target.trim()) return;
    setUrl(target);
    setBusy(true);
    setError(null);
    try {
      const r = await analyzeUrl(target);
      setResult(r);
      setHistory(h => [r, ...h.filter(x => x.v3.input !== r.v3.input)].slice(0, 8));
      setParams({ url: target }, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const initial = params.get('url');
    if (initial) run(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const v3 = result?.v3;
  const displayVerdict = result
    ? (result.model_verdict || (result.verdict === 'WELL_KNOWN' ? result.model_verdict : result.verdict) || 'BENIGN')
    : null;
  const style = displayVerdict ? VERDICT_STYLE[displayVerdict] || VERDICT_STYLE.BENIGN : null;
  const pb = result?.public_briefing;

  return (
    <div className="flex h-full w-full overflow-hidden bg-black/20 backdrop-blur-3xl">
      <Sidebar card={card} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-20 flex-shrink-0 items-center justify-between border-b border-white/5 bg-black/20 px-8">
          <div>
            <h2 className="text-sm font-black uppercase tracking-[0.3em]">URL threat analysis</h2>
            <p className="mt-0.5 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Frozen V3 model · exact SHAP on URL parts · reads the text of the address only
            </p>
          </div>
          <div className="hidden items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-1.5 md:flex">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">Research demo · not a security product</span>
          </div>
        </header>

        <div className="custom-scrollbar flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1400px] space-y-6 p-8">
            <Panel title="Scan a URL" icon={Search}>
              <form onSubmit={e => { e.preventDefault(); run(url); }} className="flex gap-3">
                <input
                  value={url}
                  onChange={e => setUrl(e.target.value)}
                  placeholder="Paste a URL, for example http://paypal.com.secure-login.verify-account.xyz/update"
                  className="flex-1 rounded-xl border border-white/10 bg-black/60 px-4 py-3 font-mono text-sm outline-none focus:border-cyan-500/50"
                  spellCheck={false}
                />
                <button
                  disabled={busy || !url.trim()}
                  className="rounded-xl px-8 py-3 text-sm font-black uppercase tracking-wider text-black disabled:opacity-40"
                  style={{ background: 'linear-gradient(135deg,#22d3ee,#818cf8)' }}
                >
                  {busy ? 'Analysing…' : 'Analyse'}
                </button>
              </form>
              <p className="mt-3 text-[11px] text-zinc-500">
                The model was trained on an old public dataset (651,191 URLs). It never opens the URL and makes mistakes on everyday sites.
              </p>

              {examples && (
                <div className="mt-5 space-y-3">
                  <div>
                    <div className="mb-2 text-[10px] font-black uppercase tracking-widest text-zinc-500">Held-out test URLs (label = dataset class)</div>
                    <div className="flex flex-wrap gap-2">
                      {examples.held_out.map(e => (
                        <button key={e.url} onClick={() => run(e.url)} title={e.url}
                          className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold transition-colors hover:bg-white/10 ${e.label.startsWith('wrong') ? 'border-amber-500/30 text-amber-300' : 'border-white/10 text-zinc-300'}`}>
                          {e.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 text-[10px] font-black uppercase tracking-widest text-zinc-500">Everyday URLs the model gets wrong</div>
                    <div className="flex flex-wrap gap-2">
                      {examples.everyday.map(e => (
                        <button key={e.url} onClick={() => run(e.url)} title={e.url}
                          className="rounded-lg border border-rose-500/30 px-3 py-1.5 text-[11px] font-bold text-rose-300 transition-colors hover:bg-white/10">
                          {e.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              {error && <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}
            </Panel>

            <AnimatePresence mode="wait">
              {result && v3 && style && (
                <motion.div key={result.incident_id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                  <div className="space-y-6 xl:col-span-8">
                    <section className={`rounded-3xl border p-6 ${style.ring}`}>
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <style.icon className={`h-10 w-10 ${style.text}`} />
                          <div>
                            <div className={`text-3xl font-black uppercase tracking-tight ${style.text}`}>
                              {CLASS_TITLE[v3.predicted_class] || style.title}
                            </div>
                            <div className="text-sm text-zinc-300">
                              <span className="font-bold text-white">{pct(result.confidence)}</span> confidence
                              {' · '}risk {result.risk_band} ({result.risk_score}/100)
                            </div>
                          </div>
                        </div>
                        <div className="text-right text-[10px] uppercase tracking-widest text-zinc-500">
                          <div>{result.incident_id}</div>
                          <div>{v3.model_calls} model calls · {Math.round(v3.explain_ms)} ms</div>
                        </div>
                      </div>
                      <div className="mt-5 text-[10px] font-black uppercase tracking-widest text-zinc-500">Cleaned URL (scheme and www. removed)</div>
                      <div className="mt-2 rounded-xl bg-black/50 p-4">
                        <HighlightedUrl cleaned={v3.cleaned} parts={v3.parts} />
                      </div>
                      <div className="mt-3"><Legend cls={v3.predicted_class} /></div>
                    </section>

                    <Panel title={`How the parts of the URL moved the ${v3.predicted_class} score`} icon={Cpu}
                      right={<span className="text-[10px] text-zinc-500">effects in percentage points</span>}>
                      {v3.n_units === 0 ? (
                        <p className="text-sm text-zinc-400">This address has no letter or digit parts, so there is nothing to explain.</p>
                      ) : (
                        <>
                          <p className="mb-4 text-sm text-zinc-300">
                            With every part deleted (<code className="rounded bg-white/10 px-1.5 font-mono">{v3.empty_string || '(empty)'}</code>) the
                            model scores {v3.predicted_class} at <b>{pct(v3.v_empty)}</b>. The parts together move it to <b>{pct(v3.v_full)}</b>.
                          </p>
                          <SegmentBars parts={v3.parts} />
                          {!v3.in_study_range && (
                            <p className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-2 text-xs text-amber-300">
                              This URL has {v3.n_segments} parts. URLs with fewer than 6 parts were outside the explanation study.
                            </p>
                          )}
                          {v3.n_segments > v3.n_units && (
                            <p className="mt-3 text-xs text-zinc-500">
                              {v3.n_segments} parts were merged into {v3.n_units} neighbouring groups, exactly as in the experiment.
                            </p>
                          )}
                        </>
                      )}
                      <details className="group mt-5 rounded-xl border border-white/5 bg-white/5 px-4 py-3 text-xs text-zinc-400">
                        <summary className="flex cursor-pointer list-none items-center gap-2 font-bold text-zinc-300">
                          <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" /> How this is computed
                        </summary>
                        <p className="mt-2 leading-relaxed">
                          The URL is cut into parts (runs of letters and digits, at most 10). Every combination of parts is deleted, the
                          URL is rebuilt and re-scored by the full V3 stack each time ({v3.model_calls} calls here), and each part gets its
                          average effect on the predicted class's probability: exact Shapley values. The effects add up to the full score
                          minus the score with every part deleted. Replacing parts with other characters instead of deleting them can give
                          different top parts; the research found the masking rule matters more than the choice between SHAP and LIME.
                        </p>
                      </details>
                    </Panel>
                  </div>

                  <div className="space-y-6 xl:col-span-4">
                    <section className="relative aspect-square overflow-hidden rounded-3xl border border-white/10 bg-black/60">
                      <div className="absolute left-5 top-4 z-10 text-[10px] font-black uppercase tracking-[0.25em] text-cyan-400">Risk monitor</div>
                      <CyberRiskOrb riskScore={result.risk_score} label={result.risk_band} className="h-full w-full" />
                      <div className="absolute bottom-3 left-0 right-0 text-center text-[10px] text-zinc-500">
                        Risk score = 100 × (1 − benign probability)
                      </div>
                    </section>
                    <Panel title="Class probabilities">
                      <ProbabilityBars probabilities={v3.probabilities} predicted={v3.predicted_class} />
                    </Panel>
                    <Panel title="What this means" icon={Terminal}>
                      {pb ? (
                        <>
                          <p className="text-sm font-semibold leading-relaxed text-zinc-200">{pb.summary}</p>
                          {pb.noticed?.length > 0 && (
                            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-zinc-300">
                              {pb.noticed.map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>
                          )}
                          <div className="mt-4 rounded-xl border border-cyan-500/10 bg-cyan-500/5 p-3 text-xs text-zinc-300">
                            <div className="mb-1 font-black uppercase tracking-widest text-cyan-400">Recommended action</div>
                            {pb.advice}
                          </div>
                          <p className="mt-3 text-[10px] text-zinc-600">{pb.disclaimer}</p>
                          {result.narration_mode === 'llm_polish' && (
                            <p className="mt-2 text-[10px] font-bold uppercase tracking-widest text-violet-300">AI wording</p>
                          )}
                        </>
                      ) : (
                        <>
                          <p className="text-sm leading-relaxed text-zinc-300">{result.explanation}</p>
                          <div className="mt-4 rounded-xl border border-cyan-500/10 bg-cyan-500/5 p-3 text-xs text-zinc-300">
                            <div className="mb-1 font-black uppercase tracking-widest text-cyan-400">Recommended action</div>
                            {result.action}
                          </div>
                        </>
                      )}
                    </Panel>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {history.length > 1 && (
              <Panel title="This session" icon={History}>
                <div className="divide-y divide-white/5">
                  {history.map(h => (
                    <button key={h.incident_id} onClick={() => { setResult(h); setUrl(h.v3.input); }}
                      className="flex w-full items-center justify-between gap-4 py-2 text-left text-xs hover:bg-white/5">
                      <span className="truncate font-mono text-zinc-300">{h.v3.cleaned}</span>
                      <span className={`flex-shrink-0 font-bold ${(VERDICT_STYLE[h.model_verdict] || VERDICT_STYLE.BENIGN).text}`}>
                        {h.v3.predicted_class} {pct(h.confidence)}
                      </span>
                    </button>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
