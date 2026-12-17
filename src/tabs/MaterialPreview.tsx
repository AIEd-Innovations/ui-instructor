import { useState } from 'react';

import { downloadExport, stepStatus } from '../api/curriculum';
import GenerateLabModal from '../components/GenerateLabModal';
import { ApprovalPill, CritiqueNotice, ErrorState, LoadingState, Notice, RefineBar } from '../components/labBits';
import { useLab } from '../state/labStore';
import { useLlmSettings } from '../state/useLlmSettings';

export default function MaterialPreview() {
  const { lab, loading, error, notGenerated, needsCourse, busy, refresh, generate, approveStep, generateStep } = useLab();
  const { apiKey } = useLlmSettings();
  const [showGenerate, setShowGenerate] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (loading) return <LoadingState what="lab material" />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;

  const generateModal = showGenerate && (
    <GenerateLabModal
      initialTitle={lab?.title ?? ''}
      initialObjectives={lab?.learning_objectives ?? []}
      replacesExisting={lab !== null}
      onGenerate={generate}
      onClose={() => setShowGenerate(false)}
    />
  );

  if (notGenerated || !lab) {
    return (
      <>
        <div className="content-card empty-state">
          <h2>No lab material yet</h2>
          <p>
            {needsCourse
              ? 'Add a course in the left sidebar, and your API key, when you are ready to create a lab.'
              : 'Upload a lecture PDF on the left if you want the agent to work from it, then generate the lab spec, quiz and rubric.'}
          </p>
          {!needsCourse && apiKey === '' && (
            <p>Add your API key in the sidebar before generating. It stays in this browser tab only.</p>
          )}
          <button className="btn-primary" onClick={() => setShowGenerate(true)} disabled={needsCourse}>
            Generate Lab Material
          </button>
        </div>
        {generateModal}
      </>
    );
  }

  const specStatus = stepStatus(lab, 'spec');
  const rubricStatus = stepStatus(lab, 'rubric');
  const hasRubric = lab.rubric.criteria.length > 0;
  const tasksApproved = specStatus === 'approved' && rubricStatus === 'approved';

  async function exportPdf(kind: 'lab' | 'quiz' | 'rubric') {
    setActionError(null);
    try {
      await downloadExport(kind);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function act(action: () => Promise<void>) {
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function approveTasks() {
    if (specStatus !== 'approved') await approveStep('spec');
    if (rubricStatus !== 'approved') await approveStep('rubric');
  }

  return (
    <>
      <div className="content-card">
        <div className="content-header">
          <div className="content-title">
            <h2>{lab.title}</h2>
            <p>
              {lab.learning_objectives.length} objectives · {lab.estimated_duration_min} min ·
              version {lab.version} · Spec <ApprovalPill status={specStatus} /> · Rubric{' '}
              <ApprovalPill status={hasRubric ? rubricStatus : 'pending'} />
            </p>
          </div>
          <div className="content-actions">
            <button className="btn-outline" onClick={() => setShowGenerate(true)} disabled={busy}>
              Start over
            </button>
            <button className="btn-outline" onClick={() => void exportPdf('lab')}>
              Export PDF
            </button>
            <div className="content-actions-divider" />
            <button
              className="btn-approve"
              onClick={() => void act(approveTasks)}
              disabled={busy || !hasRubric || tasksApproved}
              title={hasRubric ? undefined : 'Generate the rubric first'}
            >
              {tasksApproved ? 'Lab tasks approved' : 'Approve lab tasks'}
            </button>
          </div>
        </div>

        <hr className="content-divider" />

        {/* Check typos is off until the material reviewer agent replaces it. <TypoCheck /> */}

        {actionError && <Notice kind="error">{actionError}</Notice>}
        <CritiqueNotice step="spec" />

        {tasksApproved && lab.approval_status !== 'approved' && (
          <Notice kind="info">Spec and rubric approved. Next: generate the quiz in the Lab Quiz tab.</Notice>
        )}

        {lab.approval_status === 'approved' && lab.approved_by && (
          <Notice kind="info">
            Lab approved by {lab.approved_by}
            {lab.approval_notes ? ` — ${lab.approval_notes}` : ''}
          </Notice>
        )}

        <h3 className="section-heading">Learning objectives</h3>
        <ul className="objective-list">
          {lab.learning_objectives.map(objective => (
            <li key={objective}>{objective}</li>
          ))}
        </ul>

        <h3 className="section-heading">Lab specification</h3>
        <pre className="spec-text">{lab.spec_markdown}</pre>

        {lab.material_content ? (
          <p className="source-note">
            Generated using {lab.material_content.length.toLocaleString()} characters of
            uploaded material.
          </p>
        ) : (
          <p className="source-note">No uploaded material was used for this lab.</p>
        )}

        <RefineBar
          placeholder='e.g. "Add a section on recursion" or "Make the setup shorter"'
          hint="Feedback rewrites the spec. Once you change it, the rubric and quiz have to be approved again."
          disabled={busy}
          onSend={feedback => generateStep('spec', feedback)}
        />

        <h3 className="section-heading">
          Rubric {hasRubric && <ApprovalPill status={rubricStatus} />}
        </h3>
        <CritiqueNotice step="rubric" />
        {!hasRubric && (
          <div className="empty-state">
            <p>The rubric grades the lab, so it is written from the spec. Generate it, then approve both together.</p>
            <button className="btn-primary" disabled={busy} onClick={() => void act(() => generateStep('rubric'))}>
              {busy ? 'Generating…' : 'Generate rubric'}
            </button>
          </div>
        )}
        {hasRubric && (
          <>
            <p className="source-note">
              Code {Math.round(lab.rubric.code_weight * 100)}% · Report{' '}
              {Math.round(lab.rubric.report_weight * 100)}% · Manual{' '}
              {Math.round(lab.rubric.manual_weight * 100)}%
            </p>
            <ul className="objective-list">
              {lab.rubric.criteria.map(criterion => (
                <li key={criterion.name}>
                  <strong>{criterion.name}</strong> ({Math.round(criterion.weight * 100)}%) —{' '}
                  {criterion.description}
                </li>
              ))}
            </ul>
            <button className="btn-outline" onClick={() => void exportPdf('rubric')}>
              Export rubric PDF
            </button>{' '}
            <button className="btn-outline" disabled={busy} onClick={() => void act(() => generateStep('rubric'))}>
              {busy ? 'Generating…' : 'Rewrite from the current spec'}
            </button>
            <RefineBar
              placeholder='e.g. "Weight correctness higher" or "Add a criterion for testing"'
              hint="Rewrites the rubric with your feedback."
              disabled={busy}
              onSend={feedback => generateStep('rubric', feedback)}
            />
          </>
        )}
      </div>
      {generateModal}
    </>
  );
}
