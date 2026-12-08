import { describe, expect, it } from 'vitest';
import { DEFAULT_LAB_ID, getLabId, newLabId, setLabId } from './labSelection';
import { setCourse } from './course';

describe('newLabId', () => {
  it('starts with the course id and ends in a random number', () => {
    expect(newLabId('pkalathas_4821_csc2050_0937', [])).toMatch(/^pkalathas_4821_csc2050_0937_lab_\d{4}$/);
  });

  it('keeps the same id until that lab exists, so uploads made for it are not lost', () => {
    const draft = newLabId('c', []);
    expect(newLabId('c', ['lab4'])).toBe(draft);
    expect(newLabId('c', [draft])).not.toBe(draft);
  });
});

describe('the chosen lab', () => {
  it('is remembered separately for each course', () => {
    setCourse('course_a');
    expect(getLabId()).toBe(DEFAULT_LAB_ID);
    setLabId('course_a_lab_02');
    setCourse('course_b');
    expect(getLabId()).toBe(DEFAULT_LAB_ID);
    setCourse('course_a');
    expect(getLabId()).toBe('course_a_lab_02');
  });
});
