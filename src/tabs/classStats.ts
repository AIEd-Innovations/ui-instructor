// Class statistics worked out from each student's current grade (the rows the submissions table shows).
import type { SubmissionRow } from './submissionRows';

export interface ClassStats {
  students: number;
  /** Mean percentage over real scores; null when there are none. */
  average: number | null;
  needsReview: number;
  reviewed: number;
  distribution: { label: string; count: number }[];
  /** Mock grades are listed but are not real, so they stay out of the average and distribution. */
  mock: number;
  /** Failed automatic grades that no instructor has scored yet. */
  unscored: number;
}

const BANDS = [
  { label: '90–100 (A)', min: 90 },
  { label: '80–89 (B)', min: 80 },
  { label: '70–79 (C)', min: 70 },
  { label: '60–69 (D)', min: 60 },
  { label: 'Below 60', min: -Infinity },
];

export function classStats(rows: SubmissionRow[]): ClassStats {
  const percents = rows.flatMap(r => (!r.mock && r.score !== null && r.maxScore > 0 ? [(r.score / r.maxScore) * 100] : []));
  const distribution = BANDS.map(b => ({ label: b.label, count: 0 }));
  for (const p of percents) distribution[BANDS.findIndex(b => p >= b.min)].count += 1;
  return {
    students: rows.length,
    average: percents.length ? Math.round((percents.reduce((a, b) => a + b, 0) / percents.length) * 10) / 10 : null,
    needsReview: rows.filter(r => r.status === 'Needs Review').length,
    reviewed: rows.filter(r => r.status === 'Reviewed').length,
    distribution,
    mock: rows.filter(r => r.mock).length,
    unscored: rows.filter(r => !r.mock && r.score === null).length,
  };
}
