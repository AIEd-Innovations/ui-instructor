// Direct client for the Assessment agent (no orchestrator).
// Endpoint reference: assessment_agent/api/routes.py. Result shapes mirror assessment_agent/models.py.
//
// Set VITE_ASSESSMENT_URL in .env.local (e.g. http://localhost:8000). When it is unset the UI
// does not call the agent and shows sample data instead.

import { authHeaders } from '../auth/auth';
import { getCourseId, withCourse } from '../state/course';
import { DEFAULT_LAB_ID, getLabId } from '../state/labSelection';
import { assessmentLlmHeaders, assessmentModelHeaders } from './llmKey';

const BASE = import.meta.env.VITE_ASSESSMENT_URL ?? '';
// "Send to Assessment Agent" imports a lab under its own ID, so the lab's assignment is the default.
// VITE_ASSIGNMENT_ID renames only the default lab's assignment; every other lab uses its own ID.
export function getAssignmentId(): string {
  const labId = getLabId();
  return (labId === DEFAULT_LAB_ID && import.meta.env.VITE_ASSIGNMENT_ID) || labId;
}
export const assessmentConfigured = BASE !== '';

const TIMEOUT_MS = 20_000;
// Grading is one model call per submission and can take up to a minute with a real model.
const GRADING_TIMEOUT_MS = 120_000;

/** The instructor's grading preferences for an assignment (assessment_agent/agent_config.py). */
export interface AssessmentAgentConfigPayload {
  tone: 'Encouraging' | 'Neutral' | 'Direct';
  feedback_detail: 'Brief' | 'Standard' | 'Detailed';
  partial_credit: 'Generous' | 'Balanced' | 'Strict';
  notes: string;
}

// ── Types (the subset of AssessmentResult the UI reads) ─────────────────────

export type ResultStatus = 'ai_graded' | 'needs_review' | 'instructor_graded';

export interface CriterionScore {
  id: string;
  name: string;
  score: number;
  max_points: number;
  justification: string;
  evidence: string;
}

/** How a grade was produced (assessment_agent/models.py). Prompt text is not kept. */
export interface ProvenanceRecord {
  spec_hash: string;
  model_id: string;
  llm_calls: { latency_ms: number; success: boolean }[];
  created_at: string;
}

export interface AssessmentResult {
  submission_id: string;
  student_id: string;
  assignment_id: string;
  files: string[];
  regrade_of: string | null;
  regrade_instructions: string;
  model: string;
  /** Graded by the offline mock model because no API key was sent: not a real grade. */
  mock: boolean;
  criteria: CriterionScore[];
  /** Sum of the criterion scores; null when grading failed. */
  score: number | null;
  max_score: number;
  feedback: { summary: string; strengths: string[]; improvements: string[]; next_steps: string[] } | null;
  status: ResultStatus;
  review_reasons: string[];
  /** Set by an instructor; replaces score. */
  final_score: number | null;
  instructor_notes?: string;
  created_at: string;
  /** Missing on results saved before the agent recorded it. */
  provenance?: ProvenanceRecord | null;
}

// ── Requests ────────────────────────────────────────────────────────────────

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Every assessment request is for one course, and the agent checks the caller owns it.
    const res = await fetch(`${BASE}${withCourse(path)}`, { ...init, headers: await authHeaders(init.headers), signal: controller.signal });
    if (!res.ok) {
      // FastAPI puts the reason in "detail"; show it when there is one.
      const detail = res.status === 403
        ? 'add or pick a course in the left sidebar first'
        : await res.json().then(body => body?.detail, () => undefined);
      throw new Error(typeof detail === 'string'
        ? `The assessment agent returned an error (${res.status}): ${detail}`
        : `The assessment agent returned an error (${res.status}).`);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error('The assessment agent took too long to respond.', { cause: e });
    }
    if (e instanceof Error && e.message.startsWith('The assessment agent')) throw e;
    throw new Error('Could not reach the assessment agent. Is it running?', { cause: e });
  } finally {
    clearTimeout(timer);
  }
}

// ── Endpoints ───────────────────────────────────────────────────────────────

/** Each student's current grade for the configured assignment: the newest result, including regrades. */
export function getResults(): Promise<AssessmentResult[]> {
  return request(`/results?assignment_id=${encodeURIComponent(getAssignmentId())}&latest=true`);
}

/**
 * Grade a submission again with the assignment's current rubric. The agent saves a new result
 * (with regrade_of set) and returns it; the original is left unchanged.
 *
 * The instructor's API key (see llmKey.ts) is sent with this request only, and has to be for the
 * assignment's model vendor. Without one the agent grades with its offline mock model and marks
 * the result as a mock grade.
 */
export function regradeResult(submissionId: string, instructions: string): Promise<AssessmentResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...assessmentLlmHeaders() };
  return request(
    `/results/${encodeURIComponent(submissionId)}/regrade`,
    { method: 'POST', headers, body: JSON.stringify({ instructions }) },
    GRADING_TIMEOUT_MS,
  );
}

export function getAssessmentAgentConfig(): Promise<AssessmentAgentConfigPayload> {
  return request(`/assignments/${encodeURIComponent(getAssignmentId())}/agent-config`);
}

export function saveAssessmentAgentConfig(config: AssessmentAgentConfigPayload): Promise<AssessmentAgentConfigPayload> {
  return request(`/assignments/${encodeURIComponent(getAssignmentId())}/agent-config`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
}

/**
 * Record the instructor's own grade for a submission. It replaces the AI score (the AI score stays
 * on the record) and marks the result as reviewed. No model call, so no API key is sent.
 */
export function reviewResult(submissionId: string, finalScore: number, notes: string): Promise<AssessmentResult> {
  return request(`/results/${encodeURIComponent(submissionId)}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ final_score: finalScore, notes }),
  });
}

export interface ImportAck {
  /** The assignment ids created: the assignment, and its quiz as `<id>-quiz`. */
  imported: string[];
  /** True when the lab's uploaded material came across too. */
  material: boolean;
}

/**
 * Copy an approved Curriculum Designer lab into the Assessment Agent as an assignment, so it can
 * grade against that lab's rubric. Importing again replaces the rubric and keeps uploaded solutions.
 * The agent fetches the lab itself, so the lab has to be approved there first. The assignment is
 * set to be graded with the instructor's selected model, if they have set a key.
 */
export function importLabAsAssignment(labId: string): Promise<ImportAck> {
  return request(`/assignments/import/${encodeURIComponent(labId)}`, { method: 'POST', headers: assessmentModelHeaders() });
}

/**
 * Grade one student's files against the configured assignment. Text files only (code, reports,
 * notes): the agent rejects anything that is not UTF-8. Uses the instructor's API key, which has to
 * be for the assignment's model vendor; without one the agent returns a mock grade marked as not real.
 */
export function submitForGrading(studentId: string, files: File[]): Promise<AssessmentResult> {
  const form = new FormData();
  form.append('course_id', getCourseId());
  form.append('student_id', studentId);
  form.append('assignment_id', getAssignmentId());
  for (const file of files) form.append('files', file);
  // No Content-Type: the browser sets the multipart boundary.
  return request('/submit', { method: 'POST', headers: assessmentLlmHeaders(), body: form }, GRADING_TIMEOUT_MS);
}

// ── Student submissions waiting to be graded ─────────────────────────────────

export interface PendingSubmission {
  submission_id: string;
  student_id: string;
  attempt: number;
  files: string[];
}

export interface GradeBatch {
  graded: AssessmentResult[];
  failed: { submission_id: string; student_id: string; error: string }[];
  remaining: number;
}

/** What students handed in for the assignment that nobody has graded yet. */
export function getPendingSubmissions(): Promise<PendingSubmission[]> {
  return request(`/submissions?assignment_id=${encodeURIComponent(getAssignmentId())}&graded=false`);
}

function gradeBatch(skip: string[]): Promise<GradeBatch> {
  const skipped = skip.map(id => `&skip=${encodeURIComponent(id)}`).join('');
  // A batch is several model calls in a row.
  return request(
    `/grade-pending?assignment_id=${encodeURIComponent(getAssignmentId())}&limit=3${skipped}`,
    { method: 'POST', headers: assessmentLlmHeaders() },
    3 * GRADING_TIMEOUT_MS,
  );
}

/** Grade everything waiting, a few students per request. `onProgress` hears the running totals. */
export async function gradeAllPending(
  onProgress: (graded: number, remaining: number) => void = () => {},
): Promise<{ graded: number; failed: GradeBatch['failed'] }> {
  let graded = 0;
  const failed: GradeBatch['failed'] = [];
  for (;;) {
    const batch = await gradeBatch(failed.map(f => f.submission_id));
    graded += batch.graded.length;
    failed.push(...batch.failed);
    onProgress(graded, batch.remaining);
    // Stop when nothing is left, or if a batch somehow made no progress at all.
    if (batch.remaining === 0 || batch.graded.length + batch.failed.length === 0) return { graded, failed };
  }
}

// ── The grading prompt ───────────────────────────────────────────────────────

export interface GradingFile {
  content: string;
  default_content: string;
  customized: boolean;
  updated_at: string | null;
}

export function getGradingFile(): Promise<GradingFile> {
  return request('/agent-config-file');
}

export function saveGradingFile(content: string): Promise<GradingFile> {
  return request('/agent-config-file', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });
}

/** Back to the built-in prompt, and no standing preferences on this assignment either. */
export async function deleteGradingFile(): Promise<GradingFile> {
  const file = await request<GradingFile>('/agent-config-file', { method: 'DELETE' });
  await saveAssessmentAgentConfig({ tone: 'Neutral', feedback_detail: 'Standard', partial_credit: 'Balanced', notes: '' })
    .catch(() => { /* no assignment yet: there are no preferences to clear */ });
  return file;
}
