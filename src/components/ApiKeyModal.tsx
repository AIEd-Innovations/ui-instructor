import { useState } from 'react';
import Modal from './Modal';
import { LLM_MODELS, PRICES_CHECKED, PRICING_PAGES, VENDOR_NAMES, clearLlmKey, keyProblem, modelNameProblem, setLlmSettings } from '../api/llmKey';
import type { Vendor } from '../api/llmKey';
import { useLlmSettings } from '../state/useLlmSettings';

interface Props {
  onClose: () => void;
}

export default function ApiKeyModal({ onClose }: Props) {
  const saved = useLlmSettings();
  const [key, setKey] = useState('');
  const [vendor, setVendor] = useState<Vendor>(saved.vendor);
  const [modelId, setModelId] = useState(saved.modelId);
  const name = modelId.trim();
  const model = LLM_MODELS.find(m => m.id === name && m.vendor === vendor);
  const problem = modelNameProblem(name, vendor) ?? keyProblem(vendor, key);

  function pickVendor(next: Vendor) {
    setVendor(next);
    // A suggested model belongs to one vendor, so switching vendors offers that vendor's first one.
    if (!LLM_MODELS.some(m => m.id === name && m.vendor === next)) {
      setModelId(LLM_MODELS.find(m => m.vendor === next)?.id ?? '');
    }
  }

  function save() {
    // An empty field keeps the key that is already set; use "Remove key" to clear it.
    setLlmSettings({ modelId: name, vendor, ...(key.trim() ? { apiKey: key } : {}) });
    onClose();
  }

  return (
    <Modal title="Your API key" onClose={onClose}>
      <p className="modal-subtitle">
        Generating labs, requesting changes, proofreading and regrading run on your own model account.
        The key is sent with each of those requests and nowhere else.
      </p>

      <div className="llm-field">
        <label htmlFor="llm-vendor">Vendor</label>
        <select id="llm-vendor" value={vendor} onChange={e => pickVendor(e.target.value as Vendor)}>
          {(Object.keys(VENDOR_NAMES) as Vendor[]).map(v => (
            <option key={v} value={v}>{VENDOR_NAMES[v]}</option>
          ))}
        </select>
      </div>

      <div className="llm-field">
        <label htmlFor="llm-model">Model name</label>
        <input
          id="llm-model"
          list="llm-model-suggestions"
          autoComplete="off"
          spellCheck={false}
          value={modelId}
          onChange={e => setModelId(e.target.value)}
          placeholder="Pick a suggestion or type a model name"
        />
        <datalist id="llm-model-suggestions">
          {LLM_MODELS.filter(m => m.vendor === vendor).map(m => (
            <option key={m.id} value={m.id}>{m.name} · {m.price.split(' (')[0].split(' until')[0]}</option>
          ))}
        </datalist>
        {!model && name && !problem && (
          <small>
            Not in our suggestions, so no price is shown. It is sent to {VENDOR_NAMES[vendor]} as typed, and
            {' '}{VENDOR_NAMES[vendor]} reports an error if it does not know the name.
          </small>
        )}
        {model && (
          <small>
            <strong>{model.about}</strong><br />
            {model.price} per million tokens, input / output, as of {PRICES_CHECKED}.{' '}
            <a href={PRICING_PAGES[model.vendor]} target="_blank" rel="noreferrer">{VENDOR_NAMES[model.vendor]} pricing</a>.
            Your provider account needs credit for the model you pick.
          </small>
        )}
        <small>
          Used by the Curriculum Designer. A lab you send to the Assessment Agent is graded with the model
          selected when you send it.
        </small>
      </div>

      <div className="llm-field">
        <label htmlFor="llm-key">{vendor ? `${VENDOR_NAMES[vendor]} API key` : 'API key'}</label>
        <input
          id="llm-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={e => setKey(e.target.value)}
          placeholder={saved.apiKey ? '•••••••• (key is set — type to replace it)' : 'Paste your key'}
        />
        <small>
          Kept in this browser tab's memory only. It is never saved, logged or shown again, and it is
          forgotten when you reload or close the tab.
        </small>
      </div>

      <div className="notice notice-info">
        The key must be for the vendor of the model it is used with. Without a key, the servers use their
        built-in default, which may be a demo model.
      </div>

      {problem && <div className="notice notice-error">{problem}</div>}

      <div className="modal-footer">
        {saved.apiKey && (
          <button className="btn-outline" onClick={() => { clearLlmKey(); setKey(''); }}>Remove key</button>
        )}
        <button className="btn-outline" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save} disabled={problem !== null}>Save</button>
      </div>
    </Modal>
  );
}
