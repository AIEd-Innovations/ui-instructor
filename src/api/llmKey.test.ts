import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assessmentLlmHeaders,
  assessmentModelHeaders,
  clearLlmKey,
  curriculumLlmHeaders,
  getLlmSettings,
  hasLlmKey,
  keyProblem,
  setLlmSettings,
  vendorOf,
  vendorOfKey,
} from './llmKey';

// Tests run in Node, so give the module in-memory stand-ins for the browser storages.
function fakeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
}
const session = fakeStorage();
const local = fakeStorage();

beforeEach(() => {
  vi.stubGlobal('sessionStorage', session);
  vi.stubGlobal('localStorage', local);
});

afterEach(() => {
  clearLlmKey();
  session.data.clear();
  local.data.clear();
  vi.unstubAllGlobals();
});

describe('LLM key settings', () => {
  it('sends no headers until a key is set', () => {
    expect(curriculumLlmHeaders()).toEqual({});
    expect(assessmentLlmHeaders()).toEqual({});
    expect(assessmentModelHeaders()).toEqual({});
    expect(hasLlmKey()).toBe(false);
  });

  it('sends the key and model to both agents, and only the model when importing', () => {
    setLlmSettings({ apiKey: '  sk-test  ', modelId: 'gpt-6-luna' });
    expect(curriculumLlmHeaders()).toEqual({ 'X-LLM-API-Key': 'sk-test', 'X-LLM-Model': 'gpt-6-luna' });
    expect(assessmentLlmHeaders()).toEqual({ 'X-LLM-API-Key': 'sk-test', 'X-LLM-Model': 'gpt-6-luna' });
    expect(assessmentModelHeaders()).toEqual({ 'X-LLM-Model': 'gpt-6-luna' });
  });

  it('reads the vendor from a key prefix', () => {
    expect(vendorOfKey(' sk-ant-x ')).toBe('anthropic');
    expect(vendorOfKey('sk-proj-x')).toBe('openai');
    expect(vendorOfKey('AIzaX')).toBe('gemini');
    expect(vendorOfKey('something-else')).toBeUndefined();
  });

  it('will not save one vendor\'s key with another vendor\'s model', () => {
    expect(keyProblem('claude-sonnet-5-5', 'sk-proj-x')).toContain('key for OpenAI');
    expect(keyProblem('gpt-6.1-sol', 'sk-proj-x')).toBeNull();
    expect(keyProblem('gemini-3.8-flash', 'unfamiliar')).toBeNull();
    expect(keyProblem('gemini-3.8-flash', '')).toBeNull();

    setLlmSettings({ apiKey: 'sk-proj-x', modelId: 'gpt-6.1-sol' });
    expect(keyProblem('gpt-6-luna', '')).toBeNull();
    expect(keyProblem('claude-sonnet-5-5', '')).toContain('saved key was entered for OpenAI');
    expect(keyProblem('claude-sonnet-5-5', 'sk-ant-x')).toBeNull();
  });

  it('forgets the key when cleared but keeps the model', () => {
    setLlmSettings({ apiKey: 'sk-test', modelId: 'gemini-3.8-flash' });
    clearLlmKey();
    expect(hasLlmKey()).toBe(false);
    expect(getLlmSettings().modelId).toBe('gemini-3.8-flash');
  });

  it('never writes the key to browser storage', () => {
    setLlmSettings({ apiKey: 'sk-secret', modelId: 'claude-haiku-5-5' });
    const stored = JSON.stringify([...session.data, ...local.data]);
    expect(stored).not.toContain('sk-secret');
    expect(session.data.get('llm-model')).toBe('claude-haiku-5-5');
  });

  it('knows the vendor of each model', () => {
    expect(vendorOf('claude-opus-5-5')).toBe('anthropic');
    expect(vendorOf('gpt-6-astra')).toBe('openai');
    expect(vendorOf('nope')).toBeUndefined();
  });
});

describe('model descriptions', () => {
  it('every model says what it is for and what it costs', async () => {
    const { LLM_MODELS, PRICING_PAGES } = await import('./llmKey');
    for (const model of LLM_MODELS) {
      expect(model.about.length).toBeGreaterThan(10);
      expect(model.price).toMatch(/^\$\d/);
      expect(PRICING_PAGES[model.vendor]).toMatch(/^https:/);
    }
  });
});
