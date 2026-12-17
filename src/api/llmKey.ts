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

// Suggestions for the model-name field, with a short description and price. They mirror
// SUPPORTED_MODELS in both agents (curriculum-designer services/llm_models.py and
// assessment_agent llm/models.py). The list is only a convenience: an instructor can type any
// model name their vendor offers, and the agents accept it together with the vendor.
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
  // Removed: Google deprecated Gemini 4 Argon on December 15.
  // { id: 'gemini-4-argon', vendor: 'gemini', name: 'Gemini 4 Argon',
  // about: "Deprecated by Google: from December 15 it is replaced by Gemini 4 Carbon.",
  // price: '$4 / $20' },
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
  /** The model name, either one from the suggestions or one the instructor typed. */
  modelId: string;
  vendor: Vendor;
}

const MODEL_STORAGE_KEY = 'llm-model';
const VENDOR_STORAGE_KEY = 'llm-vendor';
const VENDORS: readonly Vendor[] = ['anthropic', 'openai', 'gemini'];

/** Model names are sent in a header and used in a vendor's API address, so keep them plain. */
export const MODEL_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/;

function readStoredModel(): { modelId: string; vendor: Vendor } {
  try {
    const stored = sessionStorage.getItem(MODEL_STORAGE_KEY);
    const storedVendor = sessionStorage.getItem(VENDOR_STORAGE_KEY);
    if (stored && MODEL_NAME_PATTERN.test(stored) && VENDORS.includes(storedVendor as Vendor)) {
      return { modelId: stored, vendor: storedVendor as Vendor };
    }
  } catch {
    /* storage unavailable: use the default */
  }
  return { modelId: DEFAULT_MODEL_ID, vendor: vendorOf(DEFAULT_MODEL_ID) ?? 'anthropic' };
}

let settings: LlmSettings = { apiKey: '', ...readStoredModel() };
const listeners = new Set<() => void>();

export function getLlmSettings(): LlmSettings {
  return settings;
}

export function subscribeLlmSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setLlmSettings(next: Partial<LlmSettings>): void {
  const modelId = (next.modelId ?? settings.modelId).trim();
  settings = {
    apiKey: (next.apiKey ?? settings.apiKey).trim(),
    modelId,
    // A model from the suggestions knows its own vendor; a typed one needs the vendor picked.
    vendor: next.vendor ?? vendorOf(modelId) ?? settings.vendor,
  };
  try {
    sessionStorage.setItem(MODEL_STORAGE_KEY, settings.modelId);
    sessionStorage.setItem(VENDOR_STORAGE_KEY, settings.vendor);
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
  return { 'X-LLM-API-Key': settings.apiKey, 'X-LLM-Model': settings.modelId, 'X-LLM-Vendor': settings.vendor };
}

/**
 * Headers for grading with the Assessment Agent. It grades with the model set on the
 * assignment; the model sent here lets it refuse a key that belongs to another vendor.
 */
export function assessmentLlmHeaders(): Record<string, string> {
  return curriculumLlmHeaders();
}

/**
 * Headers for sending a lab to the Assessment Agent: the model it should be graded with.
 * No key, because importing calls no model. Without a key the instructor has not set up a
 * model, so the assignment keeps the one it has.
 */
export function assessmentModelHeaders(): Record<string, string> {
  return settings.apiKey ? { 'X-LLM-Model': settings.modelId, 'X-LLM-Vendor': settings.vendor } : {};
}

export const VENDOR_NAMES: Record<Vendor, string> = { anthropic: 'Anthropic', openai: 'OpenAI', gemini: 'Google' };

/** The vendor a key's prefix points to, if it is a familiar one. */
export function vendorOfKey(apiKey: string): Vendor | undefined {
  const key = apiKey.trim();
  if (key.startsWith('sk-ant-')) return 'anthropic';
  if (key.startsWith('sk-')) return 'openai';
  if (key.startsWith('AIza')) return 'gemini';
  return undefined;
}

/** Why this model name cannot be used, or null. */
export function modelNameProblem(modelId: string, vendor: Vendor): string | null {
  const name = modelId.trim();
  if (!name) return 'Enter a model name.';
  if (!MODEL_NAME_PATTERN.test(name)) {
    return 'A model name uses letters, numbers and . _ : / - only, up to 80 characters.';
  }
  const known = vendorOf(name);
  if (known && known !== vendor) {
    return `${name} is a ${VENDOR_NAMES[known]} model. Pick ${VENDOR_NAMES[known]} as the vendor, or type another model name.`;
  }
  return null;
}

/**
 * Why this vendor and key cannot be saved together, or null. Stops one vendor's key from
 * being sent to another: a pasted key of the wrong vendor, or a saved key left in place
 * after switching to another vendor.
 */
export function keyProblem(vendor: Vendor, typedKey: string): string | null {
  const typed = vendorOfKey(typedKey);
  if (typed && typed !== vendor) {
    return `That looks like a key for ${VENDOR_NAMES[typed]}. Paste a key for ${VENDOR_NAMES[vendor]}, or pick another vendor.`;
  }
  if (!typedKey.trim() && settings.apiKey && settings.vendor !== vendor) {
    return `The saved key was entered for ${VENDOR_NAMES[settings.vendor]}. Paste a key for ${VENDOR_NAMES[vendor]} to switch.`;
  }
  return null;
}
