// Once a lab is fully approved it is sent to the Assessment Agent on its own, so the instructor
// does not have to press a separate button. The button in the Quiz tab stays as a way to resend.

import { useEffect, useRef, useState } from 'react';

import { assessmentConfigured, importLabAsAssignment } from '../api/assessment';
import type { LabMaterial } from '../api/curriculum';

export function useAutoSendToAssessment(lab: LabMaterial | null): string | null {
  const [note, setNote] = useState<string | null>(null);
  // `course lab version` already sent from this tab, so one approval sends once.
  const sent = useRef(new Set<string>());

  const key = lab && lab.approval_status === 'approved' ? `${lab.course_id} ${lab.lab_id} ${lab.version}` : null;

  useEffect(() => {
    if (!key || !assessmentConfigured || sent.current.has(key)) return;
    sent.current.add(key);
    importLabAsAssignment(lab?.lab_id ?? '')
      .then(ack => setNote(`Sent to the Assessment Agent as ${ack.imported.join(' and ')}. Grade its submissions in the Student Submissions tab.`))
      .catch(err => {
        sent.current.delete(key);
        setNote(`Could not send the lab to the Assessment Agent automatically: ${err instanceof Error ? err.message : String(err)}. You can retry from the Quiz tab.`);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return note;
}
