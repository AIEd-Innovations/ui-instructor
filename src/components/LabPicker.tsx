import { useEffect, useState } from 'react';
import { getLabKey, isConfigured, listLabs } from '../api/curriculum';
import type { LabSummary } from '../api/curriculum';
import { chosenLabId, nextLabId, setLabId } from '../state/labSelection';
import { useLab } from '../state/labStore';
import { useCourse } from '../state/useCourse';
import { useLabId } from '../state/useLabId';

const NEW_LAB = '__new__';

/**
 * Which of the course's labs is open, and the key that lets students open it.
 * Hidden when the course has no list of labs (no Curriculum Designer, or no course yet).
 */
export default function LabPicker() {
  const course = useCourse();
  const labId = useLabId();
  const { lab } = useLab();
  const [labs, setLabs] = useState<LabSummary[] | null>(null);
  const [key, setKey] = useState<{ labId: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Read again when a lab is generated or renamed, so the list shows it.
  useEffect(() => {
    if (!isConfigured()) return;
    let cancelled = false;
    listLabs(course.id)
      .then(found => {
        if (cancelled) return;
        setLabs(found);
        // First visit to this course: open its newest lab, or start its first one.
        if (!chosenLabId(course.id)) setLabId(found[0]?.lab_id ?? nextLabId(course.id, []), course.id);
      })
      .catch(() => { if (!cancelled) setLabs(null); });
    return () => { cancelled = true; };
  }, [course.id, lab?.lab_id, lab?.title]);

  useEffect(() => {
    if (!lab) return;
    let cancelled = false;
    getLabKey(lab.lab_id)
      .then(answer => { if (!cancelled) setKey({ labId: lab.lab_id, key: answer.key }); })
      .catch(() => { /* an agent without lab keys: show none */ });
    return () => { cancelled = true; };
  }, [lab]);

  if (labs === null) return null;

  const listed = labs.some(l => l.lab_id === labId);
  const studentKey = lab && key?.labId === lab.lab_id ? key.key : null;

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the key is on screen to select */
    }
  }

  return (
    <>
      <div className="panel-section-label">Lab</div>
      <select
        className="course-select"
        aria-label="Lab"
        value={labId}
        onChange={e => setLabId(e.target.value === NEW_LAB ? nextLabId(course.id, labs.map(l => l.lab_id)) : e.target.value)}
      >
        {labs.map(l => <option key={l.lab_id} value={l.lab_id}>{l.title}</option>)}
        {!listed && <option value={labId}>New lab (not generated)</option>}
        {listed && <option value={NEW_LAB}>+ New lab…</option>}
      </select>

      {studentKey && (
        <>
          <div className="panel-section-label">Student lab key</div>
          <div className="lab-key">{studentKey}</div>
          <button className="panel-btn panel-btn-ghost" onClick={() => void copy(studentKey)}>
            {copied ? 'Copied' : 'Copy Lab Key'}
          </button>
          {lab?.approval_status !== 'approved' && (
            <div className="no-file">Students can open it once the whole lab is approved.</div>
          )}
        </>
      )}
    </>
  );
}
