import React from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, Scale, ScanSearch } from 'lucide-react';
import { CyberCore3D } from '../components/CyberCore3D';

const STEPS = [
  {
    step: '01', label: 'CLEAN', lang: 'python',
    code: ['# same cleaning as training', 'url = normalize_url(raw)', '# scheme and one www. removed', '# the page is never opened'],
  },
  {
    step: '02', label: 'CLASSIFY', lang: 'python',
    code: ['# frozen V3 stack, 348 inputs', 'p = stack.predict_proba([url])', '# benign · defacement ·', '# malware · phishing'],
  },
  {
    step: '03', label: 'EXPLAIN', lang: 'python',
    code: ['# delete parts in every combination', 'v = [p(mask(url, S)) for S in subsets]', 'phi = exact_shapley(v)', '# effects add up exactly'],
  },
];

const PILLARS = [
  { icon: ScanSearch, title: 'Four-class URL model', desc: 'An XGBoost + LightGBM stack with a logistic-regression meta-model, trained on a cleaned public dataset with a fixed 70/15/15 split.' },
  { icon: Eye, title: 'Readable reasons', desc: 'Exact Shapley values over the parts of the address show which words pushed the score up or down, against a stated baseline.' },
  { icon: Scale, title: 'Honest limits', desc: 'Old dataset, text of the address only, and URLs under 6 parts were outside the explanation study.' },
];

const Hero: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div className="custom-scrollbar relative w-full overflow-y-auto overflow-x-hidden text-white">
      <section className="relative flex min-h-[calc(100vh-4rem)] flex-col justify-center overflow-hidden">
        <div className="absolute inset-x-0 bottom-0 h-[60vh] opacity-20"
          style={{ backgroundImage: 'linear-gradient(rgba(34,211,238,0.1) 1px,transparent 1px),linear-gradient(90deg,rgba(34,211,238,0.1) 1px,transparent 1px)', backgroundSize: '64px 64px', transform: 'rotateX(75deg)', transformOrigin: '50% 100%' }} />
        <div className="pointer-events-none absolute right-[5%] top-1/2 h-[600px] w-[600px] -translate-y-1/2 rounded-full bg-cyan-500/10 blur-[120px]" />

        <div className="relative z-20 mx-auto w-full max-w-[1400px] px-8 py-16 lg:px-16">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
            <div className="max-w-[620px]">
              <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
                className="mb-8 inline-flex items-center gap-2 rounded-full border border-cyan-500/20 bg-cyan-500/5 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.3em] text-cyan-400">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
                MCA research project · Semester 3 demo
              </motion.div>
              <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
                className="mb-8 text-[clamp(44px,5.5vw,80px)] font-black leading-[0.92] tracking-tighter">
                MALICIOUS URLS,
                <span className="block bg-gradient-to-r from-cyan-400 via-blue-400 to-purple-500 bg-clip-text text-transparent">EXPLAINED.</span>
              </motion.h1>
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 }}
                className="mb-10 max-w-[520px] text-[16px] leading-relaxed text-zinc-400">
                URLens classifies a URL as benign, defacement, malware or phishing with our frozen V3 model, shows which
                parts of the address moved the score using the same exact-SHAP method as our SHAP-vs-LIME study, and puts
                the result into plain English with AI wording.
              </motion.p>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="flex flex-wrap gap-5">
                <button onClick={() => navigate('/dashboard')}
                  className="group flex items-center gap-2.5 rounded-xl px-9 py-4 text-[13px] font-black uppercase tracking-wider text-black shadow-[0_0_30px_rgba(34,211,238,0.3)]"
                  style={{ background: 'linear-gradient(135deg,#22d3ee,#818cf8)' }}>
                  Open URL scanner <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </button>
              </motion.div>
              <p className="mt-8 text-[11px] text-zinc-600">
                Research demo, not a security product. It reads the text of the address only and never opens the page.
              </p>
            </div>
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1, delay: 0.2 }}
              className="relative ml-auto aspect-square w-full max-w-[620px]">
              <CyberCore3D className="h-full w-full" />
            </motion.div>
          </div>
        </div>
      </section>

      <section className="relative border-t border-white/5 bg-zinc-950/90 py-24">
        <div className="mx-auto max-w-[1400px] px-8">
          <h2 className="mb-12 text-center text-4xl font-black tracking-tighter">
            FROM ADDRESS TO <span className="bg-gradient-to-r from-cyan-400 to-purple-500 bg-clip-text text-transparent">EXPLANATION</span>
          </h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {STEPS.map(s => (
              <div key={s.step} className="overflow-hidden rounded-[28px] border border-white/10 bg-black/40">
                <div className="flex items-center gap-3 border-b border-white/5 px-5 py-4">
                  <span className="text-xs font-black text-cyan-400">{s.step}</span>
                  <span className="text-[10px] font-black uppercase tracking-widest text-cyan-400">{s.label}</span>
                  <span className="ml-auto font-mono text-[10px] text-zinc-500">{s.lang}</span>
                </div>
                <div className="min-h-[150px] px-6 py-6 font-mono text-[13px] leading-[1.8]">
                  {s.code.map((line, j) => (
                    <div key={j} className={line.startsWith('#') ? 'text-zinc-600' : 'text-zinc-200'}>{line}</div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-white/5 bg-black py-20">
        <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-5 px-8 md:grid-cols-3">
          {PILLARS.map(p => (
            <div key={p.title} className="rounded-3xl border border-white/5 bg-white/[0.02] p-7">
              <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-400">
                <p.icon className="h-5 w-5" />
              </div>
              <h3 className="mb-2 text-sm font-black uppercase tracking-tight">{p.title}</h3>
              <p className="text-xs leading-relaxed text-zinc-500">{p.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default Hero;
