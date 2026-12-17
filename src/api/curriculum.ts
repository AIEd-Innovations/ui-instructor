// Direct client for the Curriculum Designer agent (no orchestrator — see #8).
//
// Set VITE_CURRICULUM_URL in .env (copy from .env.example). The agent runs on
// port 8003 locally. Types mirror models/curriculum.py and models/files.py in
// the curriculum-designer repo.

import { authHeaders } from '../auth/auth';
import { getCourseId, withCourse } from '../state/course';
import { getLabId } from '../state/labSelection';
import { curriculumLlmHeaders } from './llmKey';

const BASE: string = import.meta.env.VITE_CURRICULUM_URL ?? '';
export const INSTRUCTOR_ID: string = import.meta.env.VITE_INSTRUCTOR_ID ?? 'instructor_1';

export const isConfigured = (): boolean => BASE !== '';

// A generated step is reviewed by the critique agent and may be written a second time: up to
// three model calls in one request.
const REQUEST_TIMEOUT_MS = 300_000;

// ── Types ────────────────────────────────────────────────────────────────────

export type QuestionType = 'short_answer' | 'multiple_choice' | 'code' | 'essay';
export type DifficultyTier = 'basic' | 'intermediate' | 'challenge';
export type ApprovalStatus = 'pending' | 'approved' | 'needs_changes';
/** The three steps of a lab, in order. Each is approved before the next is generated. */
export type Step = 'spec' | 'quiz' | 'rubric';

export interface QuizQuestion {
  id: string;
  question: string;
  type: QuestionType;
  expected_answer: string;
  rubric_points: number;
  difficulty: DifficultyTier;
  learning_objective_ref: string | null;
}

export interface RubricCriterion {
  name: string;
  weight: number;
  description: string;
}

export interface Rubric {
  code_weight: number;
  report_weight: number;
  manual_weight: number;
  criteria: RubricCriterion[];
}

export interface FeedbackEntry {
  feedback: string;
  requested_by: string;
  requested_at: string;
  resulting_version: number;
  /** Which step the feedback was about; 'all' (or missing, on older labs) for the whole lab. */
  step?: Step | 'all';
}

export interface CritiqueReport {
  step: Step;
  /** revised: sent back and written once more. unavailable: the review failed, this is the first draft. */
  outcome: 'passed' | 'revised' | 'unavailable';
  issues: string[];
}

export interface LabMaterial {
  lab_id: string;
  course_id: string;
  title: string;
  spec_markdown: string;
  quiz: QuizQuestion[];
  rubric: Rubric;
  learning_objectives: string[];
  difficulty: string;
  estimated_duration_min: number;
  material_weight: string;
  material_content: string | null;
  agent_instructions: string | null;
  approval_status: ApprovalStatus;
  approved_by: string | null;
  approval_notes: string | null;
  /** Absent on labs saved before step-by-step approval. */
  spec_status?: ApprovalStatus;
  quiz_status?: ApprovalStatus;
  rubric_status?: ApprovalStatus;
  feedback_history: FeedbackEntry[];
  /** Only on the response to a generation: what the critique agent did. Not stored with the lab. */
  critique?: CritiqueReport | null;
  version: number;
  generated_at: string;
  last_updated: string;
}

export interface LabFileSummary {
  file_id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  kind: 'material' | 'instructions';
  uploaded_by: string | null;
  uploaded_at: string;
  char_count: number;
  /** Lecture material: a student who opens the lab with its key can read this file's text. */
  share_with_students?: boolean;
}

export interface LabFileList {
  lab_id: string;
  course_id: string;
  files: LabFileSummary[];
  total_chars: number;
}

export interface GenerateParams {
  title: string;
  learning_objectives: string[];
  difficulty: string;
  estimated_duration_min: number;
  material_weight: 'strict' | 'balanced' | 'expansive';
}

// ── Plumbing ─────────────────────────────────────────────────────────────────

/** The agent returns { error: { code, message, agent } } on every non-2xx. */
export class AgentError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'AgentError';
    this.code = code;
    this.status = status;
  }
}

async function toAgentError(res: Response): Promise<AgentError> {
  let code = `HTTP_${res.status}`;
  let message = res.statusText || 'Request failed';
  try {
    const body = await res.json();
    // FastAPI nests the envelope under "detail" for raised HTTPExceptions
    const error = body?.error ?? body?.detail?.error;
    if (error) {
      code = error.code ?? code;
      message = error.message ?? message;
    }
    if (res.status === 403) message = `${message}. Add or pick a course in the left sidebar first.`;
  } catch {
    /* response had no JSON body — keep the status text */
  }
  return new AgentError(message, code, res.status);
}

/**
 * `usesModel` marks calls that make the agent call an LLM; only those carry the instructor's
 * API key and model, so the key is not sent with plain reads and uploads.
 */
async function request<T>(path: string, init?: RequestInit, usesModel = false): Promise<T> {
  if (!BASE) {
    throw new AgentError(
      'VITE_CURRICULUM_URL is not set — the UI does not know where the Curriculum Designer is running.',
      'NOT_CONFIGURED',
      0,
    );
  }

  // Generation takes 30-60 s per model call; give up well after that instead of hanging forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    const headers = usesModel ? { ...(init?.headers as Record<string, string> | undefined), ...curriculumLlmHeaders() } : init?.headers;
    // A lab belongs to a course, and the agent only lets its owner touch it.
    const url = path.startsWith('/curriculum/') || path.startsWith('/agent-configs/') ? withCourse(path) : path;
    res = await fetch(`${BASE}${url}`, { ...init, headers: await authHeaders(headers), signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AgentError('The Curriculum Designer took too long to respond.', 'TIMEOUT', 0, err);
    }
    throw new AgentError(
      `Could not reach the Curriculum Designer at ${BASE}. Is it running?`,
      'UNREACHABLE',
      0,
      err,
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) throw await toAgentError(res);
  return (await res.json()) as T;
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

// ── Who is signed in, and their courses ──────────────────────────────────────

export interface CourseSummary {
  id: string;
  name: string;
}

export interface Me {
  user: { id: string; email: string; name: string };
  courses: CourseSummary[];
}

/** The signed-in instructor and the courses they own. Fails on an agent that predates courses. */
export function getMe(): Promise<Me> {
  return request<Me>('/me');
}

export function createCourse(name: string): Promise<CourseSummary> {
  return request<CourseSummary>('/courses', json({ name }));
}

// ── Agent configuration files ────────────────────────────────────────────────

export interface AgentFileResponse {
  content: string;
  default_content: string;
  customized: boolean;
  updated_at: string | null;
}

type CurriculumAgent = 'curriculum' | 'critique';

export function getAgentFile(agent: CurriculumAgent): Promise<AgentFileResponse> {
  return request<AgentFileResponse>(`/agent-configs/${agent}`);
}

export function saveAgentFile(agent: CurriculumAgent, content: string): Promise<AgentFileResponse> {
  return request<AgentFileResponse>(`/agent-configs/${agent}`, { ...json({ content }), method: 'PUT' });
}

export function deleteAgentFile(agent: CurriculumAgent): Promise<AgentFileResponse> {
  return request<AgentFileResponse>(`/agent-configs/${agent}`, { method: 'DELETE' });
}

// ── A course's labs ──────────────────────────────────────────────────────────

export interface LabSummary {
  lab_id: string;
  title: string;
  approval_status: string;
}

/** Newest first. */
export async function listLabs(courseId: string): Promise<LabSummary[]> {
  return (await request<{ labs: LabSummary[] }>(`/courses/${encodeURIComponent(courseId)}/labs`)).labs;
}

/** The string students enter in the student site to open this lab. */
export function getLabKey(labId: string = getLabId()): Promise<{ key: string }> {
  return request<{ key: string }>(`/curriculum/${labId}/key`);
}

// ── Lab material ─────────────────────────────────────────────────────────────

export function getLab(labId: string = getLabId()): Promise<LabMaterial> {
  return request<LabMaterial>(`/curriculum/${labId}`);
}

export function generateLab(
  params: GenerateParams,
  labId: string = getLabId(),
): Promise<LabMaterial> {
  return request<LabMaterial>(
    '/curriculum/generate',
    json({
      lab_id: labId,
      course_id: getCourseId(),
      instructor_id: INSTRUCTOR_ID,
      ...params,
    }),
    true,
  );
}

/** Start a lab step by step: the agent writes only the spec, then waits for approval. */
export function generateSpec(
  params: GenerateParams,
  labId: string = getLabId(),
): Promise<LabMaterial> {
  return request<LabMaterial>(
    '/curriculum/generate-spec',
    json({
      lab_id: labId,
      course_id: getCourseId(),
      instructor_id: INSTRUCTOR_ID,
      ...params,
    }),
    true,
  );
}

/**
 * Generate or regenerate one step. With `feedback` the agent addresses it. The rubric is written
 * from the spec alone and the quiz needs an approved spec; changing the spec sends both back to pending.
 */
export function generateStep(
  step: Step,
  feedback?: string,
  labId: string = getLabId(),
): Promise<LabMaterial> {
  return request<LabMaterial>(
    `/curriculum/${labId}/steps/${step}/generate`,
    json({ requested_by: INSTRUCTOR_ID, ...(feedback ? { feedback } : {}) }),
    true,
  );
}

export function approveStep(step: Step, notes = '', labId: string = getLabId()): Promise<LabMaterial> {
  return request<LabMaterial>(
    `/curriculum/${labId}/steps/${step}/approve`,
    json({ approved_by: INSTRUCTOR_ID, notes }),
  );
}

/**
 * A step's approval status. Labs saved before step-by-step approval have no per-step fields:
 * for those, an approved lab has all three steps approved and anything else is pending.
 */
export function stepStatus(lab: LabMaterial, step: Step): ApprovalStatus {
  return lab[`${step}_status`] ?? (lab.approval_status === 'approved' ? 'approved' : 'pending');
}

export function approveLab(notes = '', labId: string = getLabId()): Promise<LabMaterial> {
  return request<LabMaterial>(
    `/curriculum/${labId}/approve`,
    json({ approved_by: INSTRUCTOR_ID, notes }),
  );
}

/** Records the feedback and regenerates quiz + rubric. The spec is preserved. */
export function requestChanges(
  feedback: string,
  labId: string = getLabId(),
): Promise<LabMaterial> {
  return request<LabMaterial>(
    `/curriculum/${labId}/request-changes`,
    json({ feedback, requested_by: INSTRUCTOR_ID }),
    true,
  );
}

// ── Files ────────────────────────────────────────────────────────────────────

export function listFiles(labId: string = getLabId()): Promise<LabFileList> {
  return request<LabFileList>(`/curriculum/${labId}/files`);
}

export interface UploadAck {
  lab_id: string;
  field: string;
  chars_stored: number;
  message: string;
}

export function uploadMaterial(
  files: File[],
  labId: string = getLabId(),
  shareWithStudents = false,
): Promise<UploadAck> {
  const form = new FormData();
  for (const file of files) form.append('files', file);
  // Only sent when set, so an older Curriculum Designer sees the request it always has.
  if (shareWithStudents) form.append('share_with_students', 'true');
  return request<UploadAck>(`/curriculum/${labId}/upload-material`, {
    method: 'POST',
    body: form, // no Content-Type: the browser sets the multipart boundary
  });
}

export function uploadInstructions(
  instructions: string,
  labId: string = getLabId(),
): Promise<UploadAck> {
  return request<UploadAck>(
    `/curriculum/${labId}/upload-instructions`,
    json({ instructions }),
  );
}

/** Share an uploaded file with the lab's students as lecture material, or stop sharing it. */
export function setFileSharing(fileId: string, share: boolean, labId: string = getLabId()): Promise<LabFileSummary> {
  return request<LabFileSummary>(`/curriculum/${labId}/files/${fileId}/sharing`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ share_with_students: share }),
  });
}

export interface DeleteFileAck {
  file_id: string;
  deleted: boolean;
  message: string;
}

export function deleteFile(fileId: string, labId: string = getLabId()): Promise<DeleteFileAck> {
  return request<DeleteFileAck>(`/curriculum/${labId}/files/${fileId}`, {
    method: 'DELETE',
  });
}

// ── Proofreading ─────────────────────────────────────────────────────────────

export interface TypoIssue {
  location: string;
  type: 'typo' | 'inconsistency' | 'ambiguity' | 'factual';
  suggestion: string;
}

/** Proofreads the spec, quiz and rubric. Does not change the lab. */
export function checkTypos(labId: string = getLabId()): Promise<{ issues_found: number; issues: TypoIssue[] }> {
  return request(`/curriculum/${labId}/check-typos`, { method: 'POST' }, true);
}

// ── Exports ──────────────────────────────────────────────────────────────────

/**
 * Download a PDF. A plain link cannot carry the sign-in token, so the request is made here and
 * the file is handed to the browser.
 */
export async function downloadExport(kind: 'lab' | 'quiz' | 'rubric', labId: string = getLabId()): Promise<void> {
  if (!BASE) throw new AgentError('VITE_CURRICULUM_URL is not set.', 'NOT_CONFIGURED', 0);
  let res: Response;
  try {
    res = await fetch(`${BASE}${withCourse(`/curriculum/${labId}/export/${kind}.pdf`)}`, {
      headers: await authHeaders(),
    });
  } catch (err) {
    throw new AgentError(`Could not reach the Curriculum Designer at ${BASE}. Is it running?`, 'UNREACHABLE', 0, err);
  }
  if (!res.ok) throw await toAgentError(res);

  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = `${labId}-${kind}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// ── Display helpers ──────────────────────────────────────────────────────────

export function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
