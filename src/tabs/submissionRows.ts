import type { AssessmentResult, ProvenanceRecord } from '../api/assessment';

export type SubmissionStatus = 'Graded' | 'Needs Review' | 'Reviewed';

/** One table row, whether it came from the assessment agent or from the sample data below. */
export interface SubmissionRow {
  id: string;
  /** The agent's submission_id, used to regrade. Null for sample rows. */
  submissionId: string | null;
  name: string;
  lastName: string;
  /** Null when automatic grading failed and no instructor has graded it yet. */
  score: number | null;
  maxScore: number;
  status: SubmissionStatus;
  /** Graded by the offline mock model because no API key was sent: not a real grade. */
  mock: boolean;
  feedback: string;
  /** The grader's own score, kept after an instructor replaces it. */
  aiScore: number | null;
  instructorNotes: string;
  /** Sample rows only; the agent does not return submitted text. */
  submissionText: string | null;
  files: string[];
  grading: string[];
  reasons: string[];
  strengths: string[];
  improvements: string[];
  regradeOf: string | null;
  regradeInstructions: string;
  /** How the grade was produced; null for sample rows and older results. */
  record: { label: string; value: string }[] | null;
  /** True only for sample rows: StudentDetailModal has hard-coded data for those names, not for real students. */
  hasDetails: boolean;
}

// ── Sorting ─────────────────────────────────────────────────────────────────

export type SortKey = 'lastName' | 'score' | 'status';

// Lower rank sorts first in ascending order: items needing attention come first.
const STATUS_RANK: Record<SubmissionStatus, number> = { 'Needs Review': 0, 'Graded': 1, 'Reviewed': 2 };

export function compareRows(a: SubmissionRow, b: SubmissionRow, key: SortKey): number {
  if (key === 'score') return (a.score ?? -1) - (b.score ?? -1);
  if (key === 'status') return STATUS_RANK[a.status] - STATUS_RANK[b.status];
  return a.lastName.localeCompare(b.lastName) || a.name.localeCompare(b.name);
}

// ── Live data ───────────────────────────────────────────────────────────────

// The agent only knows a student_id (e.g. "alex_morgan"), so derive a display name from it.
function displayName(studentId: string): string {
  return studentId
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** The grading record in an instructor's words. */
export function gradingRecord(p: ProvenanceRecord | null | undefined, mock: boolean): SubmissionRow['record'] {
  if (!p) return null;
  const calls = p.llm_calls ?? [];
  const record = [{ label: 'Model', value: mock ? 'Offline test model (no API key)' : p.model_id }];
  const when = new Date(p.created_at);
  if (!Number.isNaN(when.getTime())) record.push({ label: 'Graded on', value: when.toLocaleString() });
  if (calls.length > 0) {
    const seconds = calls.reduce((total, c) => total + c.latency_ms, 0) / 1000;
    record.push({ label: 'Time taken', value: seconds < 1 ? 'under a second' : `${Math.round(seconds)} s` });
  }
  if (calls.length > 1) record.push({ label: 'Attempts', value: String(calls.length) });
  if (p.spec_hash) record.push({ label: 'Rubric version', value: p.spec_hash.slice(0, 8) });
  return record;
}

const STATUS_LABEL: Record<AssessmentResult['status'], SubmissionStatus> = {
  ai_graded: 'Graded',
  needs_review: 'Needs Review',
  instructor_graded: 'Reviewed',
};

export function rowFromResult(r: AssessmentResult): SubmissionRow {
  const name = displayName(r.student_id);
  const score = r.final_score ?? r.score;
  return {
    id: r.submission_id,
    submissionId: r.submission_id,
    name,
    lastName: name.split(' ').slice(-1)[0],
    score: score === null ? null : Math.round(score * 10) / 10,
    maxScore: r.max_score,
    status: STATUS_LABEL[r.status] ?? 'Needs Review',
    mock: r.mock,
    feedback: r.feedback?.summary ?? '',
    aiScore: r.score === null ? null : Math.round(r.score * 10) / 10,
    instructorNotes: r.instructor_notes ?? '',
    submissionText: null,
    files: r.files ?? [],
    grading: (r.criteria ?? []).map(
      c => `${c.name}: ${c.score}/${c.max_points}${c.justification ? ` — ${c.justification}` : ''}`,
    ),
    reasons: r.review_reasons ?? [],
    strengths: r.feedback?.strengths ?? [],
    improvements: r.feedback?.improvements ?? [],
    regradeOf: r.regrade_of ?? null,
    regradeInstructions: r.regrade_instructions ?? '',
    record: gradingRecord(r.provenance, r.mock),
    hasDetails: false,
  };
}

// ── Sample data (shown when the assessment agent is not configured) ─────────

function sample(
  firstName: string,
  lastName: string,
  score: number,
  status: SubmissionStatus,
  feedback: string,
  submissionText: string,
  grading: string[],
  reasons: string[] = [],
): SubmissionRow {
  return {
    id: `${firstName} ${lastName}`,
    submissionId: null,
    name: `${firstName} ${lastName}`,
    lastName,
    score,
    maxScore: 100,
    status,
    mock: false,
    feedback,
    aiScore: score,
    instructorNotes: '',
    submissionText,
    files: [],
    grading,
    reasons,
    strengths: [],
    improvements: [],
    regradeOf: null,
    regradeInstructions: '',
    record: null,
    hasDetails: true,
  };
}

export const SAMPLE_ROWS: SubmissionRow[] = [
  sample('Alex', 'M', 92, 'Graded', 'Well-structured logic. Minor edge case missed on traversal.',
    'Implemented Node, insert_head, delete and traverse. Report discusses O(1) head insertion.',
    ['-5: traversal fails on an empty list', '-3: report omits the deletion case']),
  sample('Bella', 'K', 88, 'Graded', 'Good pointer management. Review head-node deletion.',
    'Full implementation with tests for insert and delete. Report is brief.',
    ['-8: deleting the head node leaves a dangling reference', '-4: report lacks analysis']),
  sample('Carlos', 'R', 45, 'Needs Review', 'Tasks 2 and 3 incomplete. The grader was unsure how to score the report.',
    'Task 1 complete. Tasks 2 and 3 are stubs. The report describes a different data structure.',
    ['-30: tasks 2 and 3 incomplete', '-25: report does not match the code'],
    ['Unsure how to score the report: it describes a doubly linked list, but the code is singly linked.']),
  sample('Dana', 'W', 85, 'Graded', 'Solid work. Deletion edge case handled correctly.',
    'Clean implementation with docstrings. Cycle detection included as a bonus.',
    ['-10: no tests for traversal', '-5: inconsistent naming']),
  sample('Ethan', 'L', 62, 'Graded', 'Task 1 complete. Task 2 incomplete — pointer logic missing.',
    'Task 1 complete. Task 2 stops after creating nodes; links are never set.',
    ['-30: task 2 pointer logic missing', '-8: no report']),
  sample('Fiona', 'S', 79, 'Reviewed', 'Memory management correct. Minor style issues.',
    'Correct implementation with explicit cleanup. Long functions, few comments.',
    ['-12: style and readability', '-9: report missing edge cases']),
  sample('Jake', 'N', 71, 'Needs Review', 'Partial completion. Needs manual review for task 3.',
    'Tasks 1 and 2 complete. Task 3 uses an approach the grader could not match to the solution.',
    ['-15: task 3 unverified, needs manual review', '-14: partial report'],
    ['Task 3 uses recursion where the reference solution iterates; check the approach is acceptable.']),
  sample('Nina', 'Q', 48, 'Needs Review', 'Tasks 2 and 3 incomplete. Part of the submission could not be assessed.',
    'Task 1 complete. Task 2 is commented out. Task 3 is missing.',
    ['-27: tasks 2 and 3 incomplete', '-25: report missing'],
    ['Task 2 is commented out, so it could not be assessed.']),
];
