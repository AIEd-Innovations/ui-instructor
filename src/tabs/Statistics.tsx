import { useEffect, useState } from 'react';

import { getAssignmentId, assessmentConfigured, getPendingSubmissions, getResults } from '../api/assessment';
import { classStats } from './classStats';
import { SAMPLE_ROWS, compareRows, rowFromResult } from './submissionRows';
import type { SubmissionRow, SubmissionStatus } from './submissionRows';
import { useLab } from '../state/labStore';

// Deactivated until the student agent records tutoring activity: these were sample numbers with
// no data source. The "AI Assistance" list and the Prompts and Hints columns used them.
// const aiStats = [
//   { label: 'Total prompts', value: '195' },
//   { label: 'Avg per student', value: '16.3' },
//   { label: 'Progressive hints given', value: '87' },
//   { label: 'Direct answers blocked', value: '14' },
//   { label: 'Escalations to instructor', value: '3' },
//   { label: 'Avg completion time', value: '47 min' },
// ];

function statusColor(status: SubmissionStatus) {
  if (status === 'Needs Review') return 'var(--color-needs-help)';
  return 'var(--color-on-track)';
}

export default function Statistics() {
  const { lab } = useLab();
  // null until the agent has answered; only used when the agent is configured.
  const [liveRows, setLiveRows] = useState<SubmissionRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Student work with no grade yet; null while unknown or unsupported.
  const [waiting, setWaiting] = useState<number | null>(null);

  useEffect(() => {
    if (!assessmentConfigured) return;
    let cancelled = false; // ignore the answer if the tab was closed before it arrived
    getResults()
      .then(results => { if (!cancelled) setLiveRows(results.map(rowFromResult)); })
      .catch(e => { if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Request failed'); });
    getPendingSubmissions()
      .then(pending => { if (!cancelled) setWaiting(pending.length); })
      .catch(() => { /* the results error above already says if the agent is unreachable */ });
    return () => { cancelled = true; };
  }, []);

  const data = !assessmentConfigured ? SAMPLE_ROWS : liveRows;
  const stats = data ? classStats(data) : null;
  const students = [...(data ?? [])].sort((a, b) => compareRows(a, b, 'lastName'));
  const largestBand = Math.max(1, ...(stats?.distribution.map(b => b.count) ?? []));

  const cards = [
    { label: 'Class Average', value: stats?.average != null ? `${stats.average}%` : '—' },
    { label: 'Students Graded', value: stats ? stats.students - stats.unscored : '—' },
    { label: 'Waiting to Grade', value: waiting ?? '—' },
    { label: 'Needs Review', value: stats?.needsReview ?? '—' },
    { label: 'Reviewed', value: stats?.reviewed ?? '—' },
  ];

  return (
    <div className="content-card">
      <div className="content-header">
        <div className="content-title">
          <h2>{lab ? `${lab.title} — ` : ''}Statistics</h2>
          <p>
            {!assessmentConfigured && 'Demo mode: the assessment agent is not configured, so these are sample students.'}
            {assessmentConfigured && !loadError && (data ? `Each student's current grade for ${lab?.title || getAssignmentId()}` : 'Loading results…')}
            {loadError && 'Results unavailable'}
          </p>
        </div>
      </div>
      <hr className="content-divider" />

      {loadError && <div className="notice notice-error" role="alert">{loadError}</div>}
      {stats && stats.mock > 0 && (
        <div className="notice notice-info">
          {stats.mock === 1 ? '1 mock grade is' : `${stats.mock} mock grades are`} not counted in the average or distribution.
        </div>
      )}

      {/* Summary cards */}
      <div className="stats-cards">
        {cards.map(card => (
          <div key={card.label} className="stat-card">
            <div className="stat-card-label">{card.label}</div>
            <div className="stat-card-value">{card.value}</div>
          </div>
        ))}
      </div>

      <div className="stats-columns">
        {/* Left column */}
        <div>
          <div className="stats-section-title">Grade Distribution</div>
          {stats?.distribution.map(row => (
            <div key={row.label} className="grade-bar-row">
              <div className="grade-bar-label">{row.label}</div>
              <div className="grade-bar-track">
                <div className="grade-bar-fill" style={{ width: `${(row.count / largestBand) * 100}%` }} />
              </div>
              <div className="grade-bar-count">{row.count}</div>
            </div>
          ))}

          {/* <div className="stats-section-title" style={{ marginTop: 28 }}>AI Assistance</div>
          {aiStats.map(row => (
            <div key={row.label} className="ai-stat-row">
              <span style={{ color: 'var(--color-text-dark)' }}>{row.label}</span>
              <span className="ai-stat-value">{row.value}</span>
            </div>
          ))} */}
        </div>

        {/* Right column */}
        <div>
          <div className="stats-section-title">Per-Student Breakdown</div>
          <table className="ps-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Score</th>
                {/* <th>Prompts</th>
                <th>Hints</th> */}
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data && students.length === 0 && (
                <tr><td colSpan={3}>No graded submissions yet.</td></tr>
              )}
              {students.map(row => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td style={{ fontWeight: 600 }}>
                    {row.score ?? '—'}
                    <span className="score-max"> / {row.maxScore}</span>
                  </td>
                  <td style={{ color: statusColor(row.status), fontWeight: 500, fontSize: 12 }}>
                    {row.status}{row.mock && ' (mock)'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
