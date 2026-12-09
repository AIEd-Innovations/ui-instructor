// The lab the instructor is working on, remembered per course for the browser session.
//
// A new lab's id starts with its course's id (`<course>_lab_5502`), so the ids say what belongs
// to what. The number is random, so one lab's id does not give away another's. Until the course's
// labs have been listed (or with no Curriculum Designer at all) the dashboard shows `lab4`, the id
// every lab had before a course could hold several.

import { getCourseId } from './course';

export const DEFAULT_LAB_ID = 'lab4';

const STORAGE_KEY = 'labs';
// A new lab's id is kept until the lab is generated, even after the tab is closed: material
// uploaded for it is stored under that id.
const DRAFTS_KEY = 'lab-drafts';

function readStored(storage: () => Storage, key: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(storage().getItem(key) ?? '{}');
    if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
  } catch {
    /* storage unavailable or damaged: start again */
  }
  return {};
}

let chosen = readStored(() => sessionStorage, STORAGE_KEY);
let drafts = readStored(() => localStorage, DRAFTS_KEY);
const listeners = new Set<() => void>();

export const chosenLabId = (courseId: string = getCourseId()): string | undefined => chosen[courseId];

export const getLabId = (): string => chosenLabId() ?? DEFAULT_LAB_ID;

export function subscribeLab(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setLabId(labId: string, courseId: string = getCourseId()): void {
  if (chosen[courseId] === labId) return;
  chosen = { ...chosen, [courseId]: labId };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(chosen));
  } catch {
    /* the choice just will not be remembered */
  }
  listeners.forEach(listener => listener());
}

/**
 * The lab to open for a course whose labs are `listed` (newest first): the remembered one if the
 * course still has it, or is the lab being started; otherwise the newest; otherwise a new one.
 */
export function labToOpen(courseId: string, listed: readonly string[]): string {
  const remembered = chosenLabId(courseId);
  if (remembered && (listed.includes(remembered) || remembered === drafts[courseId])) return remembered;
  return listed[0] ?? newLabId(courseId, listed);
}

/** The id for a course's next lab: the one already started, or a new `<course>_lab_NNNN`. */
export function newLabId(courseId: string, taken: readonly string[]): string {
  const draft = drafts[courseId];
  if (draft && !taken.includes(draft)) return draft;
  let id: string;
  do {
    const number = crypto.getRandomValues(new Uint32Array(1))[0] % 10_000;
    id = `${courseId}_lab_${String(number).padStart(4, '0')}`;
  } while (taken.includes(id));
  drafts = { ...drafts, [courseId]: id };
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    /* the draft just lasts as long as the page */
  }
  return id;
}
