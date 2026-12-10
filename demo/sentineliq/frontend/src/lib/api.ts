export interface Part {
  index: number;
  text: string;
  start: number;
  end: number;
  n_segments: number;
  effect: number;
  top: boolean;
}

export interface V3Result {
  input: string;
  cleaned: string;
  predicted_class: string;
  probabilities: Record<string, number>;
  allowlist_match: string | null;
  n_segments: number;
  n_units: number;
  in_study_range: boolean;
  parts: Part[];
  v_full: number;
  v_empty: number;
  empty_string: string;
  model_calls: number;
  explain_ms: number;
}

export interface PublicBriefing {
  summary: string;
  noticed: string[];
  advice: string;
  disclaimer: string;
}

export interface Analysis {
  incident_id: string;
  verdict: 'MALICIOUS' | 'BENIGN' | 'WELL_KNOWN';
  model_verdict: 'MALICIOUS' | 'BENIGN';
  confidence: number;
  risk_score: number;
  risk_band: string;
  explanation: string;
  action: string;
  narration_mode?: string;
  public_briefing?: PublicBriefing;
  public_briefing_offline?: PublicBriefing;
  processing_time_ms: number;
  timestamp: string;
  v3: V3Result;
}

export interface Example {
  label: string;
  url: string;
  true?: string;
  pred?: string;
}

export interface Examples {
  note: string;
  held_out: Example[];
  everyday: Example[];
}

export interface ModelCard {
  name: string;
  classes: string[];
  test_accuracy: number;
  test_macro_f1: number;
  f1_by_class: Record<string, number>;
  checksum_ok: boolean;
  allowlist: string[];
  source: string;
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

export const getExamples = () => getJson<Examples>('/api/v1/examples');
export const getModelCard = () => getJson<ModelCard>('/api/v1/model');

export async function analyzeUrl(url: string): Promise<Analysis> {
  const body = new FormData();
  body.append('threat_type', 'url');
  body.append('content', url);
  body.append('explain', 'true');
  body.append('polish', 'true');
  const res = await fetch('/api/v1/analyze', { method: 'POST', body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Request failed (${res.status})`);
  return data;
}

export const pct = (p: number) => `${(100 * p).toFixed(1)}%`;
export const points = (e: number) => `${e >= 0 ? '+' : ''}${(100 * e).toFixed(1)}`;
