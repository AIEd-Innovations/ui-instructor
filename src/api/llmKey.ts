// The instructor's own LLM API key and model, used for every request that calls a model.
//
// The key lives in memory only: it is never written to localStorage, sessionStorage, cookies
// or the URL, so closing or reloading the tab forgets it. It is sent only in request headers,
// to the Curriculum Designer and the Assessment Agent, and never shown again once entered.
// Only the (non-secret) model choice is remembered for the session.

export type Vendor = 'anthropic' | 'openai' | 'gemini';

export interface LlmModel {
  id: string;
  vendor: Vendor;
  name: string;
  /** What the vendor says it is for, in short. */
  about: string;
  /** US dollars per million tokens, input / output, standard rate. */
  price: string;
}

// Descriptions and prices summarise the vendors' own model and pricing pages as read on this date.
// Vendors change both, so the picker shows the date and links to the page.
export const PRICES_CHECKED = 'December 4, 2026';

export const PRICING_PAGES: Record<Vendor, string> = {
  anthropic: 'https://platform.claude.com/docs/en/about-claude/pricing',
  openai: 'https://developers.openai.com/api/docs/pricing',
  gemini: 'https://ai.google.dev/gemini-api/docs/pricing',
};

// Mirrors SUPPORTED_MODELS in both agents (curriculum-designer services/llm_models.py and
// assessment_agent llm/models.py), which keep the same list. Keep the three in step.
export const LLM_MODELS: readonly LlmModel[] = [
  { id: 'claude-opus-5-5', vendor: 'anthropic', name: 'Claude Opus 5.5',
    about: "For long-running agentic coding and knowledge work.",
    price: '$4 / $20' },
  { id: 'claude-sonnet-5-5', vendor: 'anthropic', name: 'Claude Sonnet 5.5',
    about: "Anthropic's best combination of speed and intelligence.",
    price: '$2 / $10' },
  { id: 'claude-haiku-5-5', vendor: 'anthropic', name: 'Claude Haiku 5.5',
    about: "For high-volume, speed-sensitive tasks.",
    price: '$0.10 / $0.50 (more for very long prompts)' },
  { id: 'gpt-6-astra', vendor: 'openai', name: 'GPT-6 Astra',
    about: "The top GPT-6 tier, and the most expensive model here.",
    price: '$10 / $50' },
  { id: 'gpt-6.1-sol', vendor: 'openai', name: 'GPT-6.1 Sol',
    about: "A mid-priced GPT model.",
    price: '$2 / $10' },
  { id: 'gpt-6-luna', vendor: 'openai', name: 'GPT-6 Luna',
    about: "OpenAI's most efficient model, for focused, high-volume tasks.",
    price: '$0.10 / $0.50' },
  { id: 'gemini-4-argon', vendor: 'gemini', name: 'Gemini 4 Argon',
    about: "Deprecated by Google: from December 15 it is replaced by Gemini 4 Carbon.",
    price: '$4 / $20' },
  { id: 'gemini-3.8-flash', vendor: 'gemini', name: 'Gemini 3.8 Flash',
    about: "Previous-generation Flash model for software and agent work.",
    price: '$0.75 / $3.75 until Dec 31, then $1.50 / $7.50' },
  { id: 'gemini-3.5-flash-lite', vendor: 'gemini', name: 'Gemini 3.5 Flash-Lite',
    about: "Google's fastest, most cost-effective 3.5 model.",
    price: '$0.30 / $2.50' },
];

export const DEFAULT_MODEL_ID = 'claude-sonnet-5-5';

export interface LlmSettings {
  apiKey: string;
  modelId: string;
}

const MODEL_STORAGE_KEY = 'llm-model';

function readStoredModel(): string {
  try {
    const stored = sessionStorage.getItem(MODEL_STORAGE_KEY);
    if (stored && LLM_MODELS.some(m => m.id === stored)) return stored;
  } catch {
    /* storage unavailable: use the default */
  }
  return DEFAULT_MODEL_ID;
}

let settings: LlmSettings = { apiKey: '', modelId: readStoredModel() };
const listeners = new Set<() => void>();

export function getLlmSettings(): LlmSettings {
  return settings;
}

export function subscribeLlmSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setLlmSettings(next: Partial<LlmSettings>): void {
  settings = {
    apiKey: (next.apiKey ?? settings.apiKey).trim(),
    modelId: next.modelId ?? settings.modelId,
  };
  try {
    sessionStorage.setItem(MODEL_STORAGE_KEY, settings.modelId);
  } catch {
    /* the model choice just won't be remembered */
  }
  listeners.forEach(listener => listener());
}

export function clearLlmKey(): void {
  setLlmSettings({ apiKey: '' });
}

export const hasLlmKey = (): boolean => settings.apiKey !== '';

export function vendorOf(modelId: string): Vendor | undefined {
  return LLM_MODELS.find(m => m.id === modelId)?.vendor;
}

/** Headers for the Curriculum Designer: it needs the key and the model together. */
export function curriculumLlmHeaders(): Record<string, string> {
  if (!settings.apiKey) return {};
  return { 'X-LLM-API-Key': settings.apiKey, 'X-LLM-Model': settings.modelId };
}

/**
 * Headers for the Assessment Agent: only the key. It grades with the model set on the
 * assignment, so the key has to be for that model's vendor.
 */
export function assessmentLlmHeaders(): Record<string, string> {
  return settings.apiKey ? { 'X-LLM-API-Key': settings.apiKey } : {};
}
