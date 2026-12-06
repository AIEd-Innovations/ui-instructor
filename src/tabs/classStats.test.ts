import { describe, expect, it } from 'vitest';
import { classStats } from './classStats';
import { SAMPLE_ROWS } from './submissionRows';
import type { SubmissionRow } from './submissionRows';

function row(score: number | null, over: Partial<SubmissionRow> = {}): SubmissionRow {
  return { ...SAMPLE_ROWS[0], id: `${score}`, score, maxScore: 100, status: 'Graded', mock: false, ...over };
}

describe('classStats', () => {
  it('has no average when nothing is graded', () => {
    const s = classStats([]);
    expect(s.students).toBe(0);
    expect(s.average).toBeNull();
    expect(s.distribution.every(b => b.count === 0)).toBe(true);
  });

  it('averages percentages, whatever each rubric is out of', () => {
    expect(classStats([row(45), row(20, { maxScore: 25 })]).average).toBe(62.5);
  });

  it('puts each boundary score in the higher band', () => {
    const counts = classStats([100, 90, 89.9, 80, 70, 60, 59.9, 0].map(n => row(n))).distribution.map(b => b.count);
    expect(counts).toEqual([2, 2, 1, 1, 2]);
  });

  it('leaves mock and unscored grades out of the average and distribution, and says how many', () => {
    const s = classStats([row(50), row(80, { mock: true }), row(null, { status: 'Needs Review' }), row(70, { status: 'Reviewed' })]);
    expect(s).toMatchObject({ students: 4, average: 60, mock: 1, unscored: 1, needsReview: 1, reviewed: 1 });
    expect(s.distribution.reduce((a, b) => a + b.count, 0)).toBe(2);
  });
});
