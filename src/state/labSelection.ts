// The lab the instructor is working on, remembered per course for the browser session.
//
// A new lab's id starts with its course's id (`<course>_lab_01`), so the ids say what belongs
// to what. A course with no choice yet uses VITE_LAB_ID, or lab4, which older labs were saved as.

import { getCourseId } from './course';

export const DEFAULT_LAB_ID: string = import.meta.env.VITE_LAB_ID ?? 'lab4';

const STORAGE_KEY = 'labs';

function readStored(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}');
    if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
  } catch {
    /* storage unavailable or damaged: start again */
  }
  return {};
}

let chosen = readStored();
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

/** The first unused `<course>_lab_NN`. */
export function nextLabId(courseId: string, taken: readonly string[]): string {
  for (let n = 1; ; n += 1) {
    const id = `${courseId}_lab_${String(n).padStart(2, '0')}`;
    if (!taken.includes(id)) return id;
  }
}
