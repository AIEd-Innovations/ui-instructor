// Every agent's whole configuration, as the instructor sees it under Customize Agents.
//
// The instructor-side agents serve their own file and take edits per course. The student-side
// agents run in the student app, which has nowhere to take edits from yet, so a copy of their
// instructions is shown read-only.

import guardian from '../agents/student/guardian.txt?raw';
import labCompanion from '../agents/student/lab-companion.txt?raw';
import participant from '../agents/student/participant.txt?raw';
import { assessmentConfigured, deleteGradingFile, getGradingFile, saveGradingFile } from './assessment';
import { deleteAgentFile, getAgentFile, isConfigured, saveAgentFile } from './curriculum';

export interface AgentFile {
  content: string;
  customized: boolean;
  updated_at: string | null;
}

export type AgentFileId = 'curriculum' | 'critique' | 'assessment' | 'lab-companion' | 'guardian' | 'participant';

export interface AgentFileTab {
  id: AgentFileId;
  name: string;
  description: string;
  /** Why this file cannot be loaded right now, or null. */
  unavailable: () => string | null;
  load: () => Promise<AgentFile>;
  /** Absent for read-only agents. */
  save?: (content: string) => Promise<AgentFile>;
  reset?: () => Promise<AgentFile>;
}

const needsCurriculum = () => (isConfigured() ? null : 'The Curriculum Designer is not connected.');

const readOnly = (content: string) => () => Promise.resolve({ content, customized: false, updated_at: null });

function curriculumAgent(id: 'curriculum' | 'critique', name: string, description: string): AgentFileTab {
  return {
    id, name, description,
    unavailable: needsCurriculum,
    load: () => getAgentFile(id),
    save: content => saveAgentFile(id, content),
    reset: () => deleteAgentFile(id),
  };
}

export const AGENT_FILES: readonly AgentFileTab[] = [
  curriculumAgent('curriculum', 'Curriculum Designer', 'Writes the lab spec, quiz and rubric.'),
  curriculumAgent('critique', 'Critique Agent', 'Reviews each new spec, quiz and rubric once before you see it.'),
  {
    id: 'assessment',
    name: 'Assessment Agent',
    description: 'Grades each submission against the assignment’s rubric. This is the whole grading prompt.',
    unavailable: () => (assessmentConfigured ? null : 'The Assessment Agent is not connected.'),
    load: getGradingFile,
    save: saveGradingFile,
    reset: deleteGradingFile,
  },
  {
    id: 'lab-companion', name: 'Lab Companion', description: 'Helps students during a lab with hints.',
    unavailable: () => null, load: readOnly(labCompanion),
  },
  {
    id: 'guardian', name: 'Guardian', description: 'Checks student questions and answers against course policy.',
    unavailable: () => null, load: readOnly(guardian),
  },
  {
    id: 'participant', name: 'Participant', description: 'Tracks what each student asks and summarises their progress.',
    unavailable: () => null, load: readOnly(participant),
  },
];
