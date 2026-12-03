import { useEffect, useState } from 'react';
import type { AgentFile, AgentFileTab } from '../api/agentFiles';
import { Notice } from '../components/labBits';
import { formatWhen } from '../api/curriculum';

/** One agent's whole configuration file, to read, edit, save or reset. */
export default function AgentFileView({ agent }: { agent: AgentFileTab }) {
  const unavailable = agent.unavailable();
  const [file, setFile] = useState<AgentFile | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function show(next: AgentFile) {
    setFile(next);
    setText(next.content);
  }

  useEffect(() => {
    if (unavailable) return;
    let cancelled = false; // another tab may be chosen before the answer arrives
    agent.load()
      .then(next => { if (!cancelled) show(next); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [agent, unavailable]);

  async function act(action: () => Promise<AgentFile>, message: string) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      show(await action());
      setDone(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const changed = file !== null && text !== file.content;
  const readOnly = !agent.save;

  return (
    <div className="content-card">
      <div className="content-header">
        <div className="content-title">
          <h2>{agent.name}</h2>
          <p>{agent.description}</p>
        </div>
        {!readOnly && (
          <div className="content-actions">
            <button
              className="btn-outline"
              disabled={busy || file === null || (!file.customized && !changed)}
              onClick={() => {
                if (window.confirm(`Reset the ${agent.name} to the built-in configuration? Your edits for this course are discarded.`)) {
                  void act(() => agent.reset!(), 'Reset to the built-in configuration.');
                }
              }}
            >
              Reset Configuration
            </button>
            <button
              className="btn-primary"
              disabled={busy || !changed}
              onClick={() => void act(() => agent.save!(text), 'Saved. It applies from the next time this agent runs.')}
            >
              {busy ? 'Working…' : 'Save Configuration'}
            </button>
          </div>
        )}
      </div>
      <hr className="content-divider" />

      {readOnly && <Notice kind="info">Read-only. The student app runs this agent and cannot take edits from here yet.</Notice>}
      {unavailable && <Notice kind="info">{unavailable}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      {done && <Notice kind="info">{done}</Notice>}

      {file === null && !unavailable && !error && <p className="source-note">Loading configuration…</p>}
      {file !== null && (
        <>
          {!readOnly && (
            <p className="source-note">
              {file.customized
                ? `Edited for this course${file.updated_at ? ` (${formatWhen(file.updated_at)})` : ''}.`
                : 'This is the built-in configuration.'}
              {changed ? ' You have unsaved changes.' : ''}
            </p>
          )}
          <textarea
            className="agent-file"
            aria-label={`${agent.name} configuration`}
            value={text}
            readOnly={readOnly}
            disabled={busy}
            spellCheck={false}
            onChange={e => { setText(e.target.value); setDone(null); }}
          />
        </>
      )}
    </div>
  );
}
