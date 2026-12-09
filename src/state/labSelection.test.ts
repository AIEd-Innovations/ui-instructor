import { describe, expect, it } from 'vitest';
import { DEFAULT_LAB_ID, getLabId, labToOpen, newLabId, setLabId } from './labSelection';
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

describe('labToOpen', () => {
  it('opens the remembered lab when the course still has it', () => {
    setLabId('d_lab_0001', 'course_d');
    expect(labToOpen('course_d', ['d_lab_0002', 'd_lab_0001'])).toBe('d_lab_0001');
  });

  it('opens the newest lab when the remembered one is gone', () => {
    setLabId('e_lab_0001', 'course_e');
    expect(labToOpen('course_e', ['e_lab_0003', 'lab4'])).toBe('e_lab_0003');
  });

  it('opens the newest lab on a first visit, including an old lab4', () => {
    expect(labToOpen('course_f', ['lab4'])).toBe('lab4');
  });

  it('keeps a new lab that has not been generated yet', () => {
    const draft = newLabId('course_g', []);
    setLabId(draft, 'course_g');
    expect(labToOpen('course_g', ['g_lab_0001'])).toBe(draft);
  });

  it('starts a new lab in a course with none', () => {
    expect(labToOpen('course_h', [])).toMatch(/^course_h_lab_\d{4}$/);
  });
});
