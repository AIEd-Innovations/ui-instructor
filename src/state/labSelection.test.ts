import { describe, expect, it } from 'vitest';
import { DEFAULT_LAB_ID, getLabId, nextLabId, setLabId } from './labSelection';
import { setCourse } from './course';

describe('nextLabId', () => {
  it('starts with the course id and skips labs that exist', () => {
    expect(nextLabId('pkalathas_01_csc2050_01', [])).toBe('pkalathas_01_csc2050_01_lab_01');
    expect(nextLabId('c', ['c_lab_01', 'lab4', 'c_lab_03'])).toBe('c_lab_02');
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
