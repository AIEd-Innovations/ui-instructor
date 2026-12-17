import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAssignmentId, getAssessmentAgentConfig, getResults, importLabAsAssignment, regradeResult, reviewResult, saveAssessmentAgentConfig, submitForGrading } from './assessment';
import type { AssessmentResult } from './assessment';
import { DEFAULT_LAB_ID, setLabId } from '../state/labSelection';
import { clearLlmKey, setLlmSettings } from './llmKey';

function record(studentId: string, score: number): AssessmentResult {
  return {
    submission_id: `${studentId}-1`,
    student_id: studentId,
    assignment_id: 'hw1_sorting',
    files: ['sort.py'],
    regrade_of: null,
    regrade_instructions: '',
    model: 'claude-sonnet-5-5',
    mock: false,
    criteria: [],
    score,
    max_score: 100,
    feedback: null,
    status: 'ai_graded',
    review_reasons: [],
    final_score: null,
    created_at: '2026-10-05T10:00:00',
  };
}

function stubFetch(impl: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(impl));
}

function lastCall(): [string, RequestInit] {
  return vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit];
}

afterEach(() => {
  vi.unstubAllGlobals();
  clearLlmKey();
});

describe('getAssignmentId', () => {
  it('is the chosen lab, since Send to Assessment Agent imports a lab under its own ID', () => {
    expect(getAssignmentId()).toBe(DEFAULT_LAB_ID);
    setLabId('csc580_lab_0042');
    expect(getAssignmentId()).toBe('csc580_lab_0042');
    setLabId(DEFAULT_LAB_ID);
  });
});

describe('getResults', () => {
  it("asks the agent for each student's current grade", async () => {
    stubFetch(async () => Response.json([record('alex_morgan', 90), record('bella_kim', 39)]));

    const results = await getResults();

    expect(lastCall()[0]).toContain(`/results?assignment_id=${getAssignmentId()}&latest=true`);
    expect(results.map(r => r.score)).toEqual([90, 39]);
  });

  it('returns an empty list when nothing has been graded', async () => {
    stubFetch(async () => Response.json([]));
    expect(await getResults()).toEqual([]);
  });

  it('turns an HTTP error into a readable message', async () => {
    stubFetch(async () => new Response('boom', { status: 500 }));
    await expect(getResults()).rejects.toThrow('The assessment agent returned an error (500).');
  });

  it('says so when the agent cannot be reached', async () => {
    stubFetch(async () => { throw new TypeError('Failed to fetch'); });
    await expect(getResults()).rejects.toThrow('Could not reach the assessment agent. Is it running?');
  });
});

describe('regradeResult', () => {
  it('posts the notes and sends the API key as a header', async () => {
    const regraded = { ...record('alex_morgan', 95), submission_id: 'new1', regrade_of: 'alex_morgan-1' };
    stubFetch(async () => Response.json(regraded));

    setLlmSettings({ apiKey: ' sk-test ' });
    const result = await regradeResult('alex_morgan-1', 'Recursion is fine.');

    const [url, init] = lastCall();
    expect(url).toContain('/results/alex_morgan-1/regrade');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ instructions: 'Recursion is fine.' }));
    expect((init.headers as Record<string, string>)['X-LLM-API-Key']).toBe('sk-test');
    expect(result).toEqual(regraded);
  });

  it('sends no key header when no key was entered', async () => {
    stubFetch(async () => Response.json(record('alex_morgan', 80)));
    await regradeResult('alex_morgan-1', '');
    expect(lastCall()[1].headers).not.toHaveProperty('X-LLM-API-Key');
  });

  it("shows the agent's reason when it refuses", async () => {
    stubFetch(async () => Response.json(
      { detail: 'The submitted files were not stored for this result; resubmit to grade it again' },
      { status: 409 },
    ));
    await expect(regradeResult('old', '')).rejects.toThrow(
      'The assessment agent returned an error (409): The submitted files were not stored',
    );
  });
});

describe('assessment agent configuration', () => {
  const agentConfig = {
    tone: 'Encouraging' as const,
    feedback_detail: 'Detailed' as const,
    partial_credit: 'Strict' as const,
    notes: '',
  };

  it('loads the assignment configuration', async () => {
    stubFetch(async () => Response.json(agentConfig));
    await expect(getAssessmentAgentConfig()).resolves.toEqual(agentConfig);
  });

  it('saves the assignment configuration as JSON', async () => {
    stubFetch(async () => Response.json(agentConfig));
    await saveAssessmentAgentConfig(agentConfig);
    const [url, init] = lastCall();
    expect(url).toContain(`/assignments/${getAssignmentId()}/agent-config`);
    expect(init.method).toBe('PUT');
    expect(init.body).toBe(JSON.stringify(agentConfig));
  });
});

describe('reviewResult', () => {
  it('posts the instructor grade and sends no API key', async () => {
    stubFetch(async () => Response.json({ ...record('alex_morgan', 70), final_score: 88, status: 'instructor_graded' }));
    setLlmSettings({ apiKey: 'sk-test' });

    const result = await reviewResult('sub 1', 88, 'good');

    const [url, init] = lastCall();
    expect(url).toContain('/results/sub%201/review');
    expect(JSON.parse(String(init.body))).toEqual({ final_score: 88, notes: 'good' });
    expect(JSON.stringify(init.headers)).not.toContain('sk-test');
    expect(result.status).toBe('instructor_graded');
  });

  it('shows the agent\'s reason when the grade is refused', async () => {
    stubFetch(async () => Response.json({ detail: 'final_score cannot exceed 100' }, { status: 400 }));
    await expect(reviewResult('s1', 120, '')).rejects.toThrow('final_score cannot exceed 100');
  });
});

describe('importLabAsAssignment', () => {
  it('says which model to grade with, without sending the key', async () => {
    stubFetch(async () => Response.json({ imported: ['lab4'], material: false }));
    setLlmSettings({ apiKey: 'sk-proj-x', modelId: 'gpt-6.1-sol' });
    await importLabAsAssignment('lab4');
    expect(lastCall()[1].headers).toEqual({ 'X-LLM-Model': 'gpt-6.1-sol', 'X-LLM-Vendor': 'openai' });
  });

  it('imports a lab by id', async () => {
    stubFetch(async () => Response.json({ imported: ['lab4', 'lab4-quiz'], material: true }));
    const ack = await importLabAsAssignment('lab4');
    const [url, init] = lastCall();
    expect(url).toContain('/assignments/import/lab4');
    expect(init.method).toBe('POST');
    expect(ack.imported).toEqual(['lab4', 'lab4-quiz']);
  });
});

describe('submitForGrading', () => {
  it('uploads the files as a form with the key header and no JSON content type', async () => {
    stubFetch(async () => Response.json(record('alex_morgan', 90)));
    setLlmSettings({ apiKey: 'sk-test' });

    const files = [new File(['print(1)'], 'a.py'), new File(['notes'], 'report.md')];
    await submitForGrading('alex_morgan', files);

    const [url, init] = lastCall();
    expect(url).toContain('/submit');
    expect(init.method).toBe('POST');
    const form = init.body as FormData;
    expect(form.get('student_id')).toBe('alex_morgan');
    expect(form.get('assignment_id')).toBe(getAssignmentId());
    expect(form.getAll('files')).toHaveLength(2);
    expect(init.headers).toEqual({ 'X-LLM-API-Key': 'sk-test', 'X-LLM-Model': expect.any(String), 'X-LLM-Vendor': expect.any(String) });
  });

  it('shows why the agent refused a file', async () => {
    stubFetch(async () => Response.json({ detail: 'a.pdf is not a UTF-8 text file' }, { status: 400 }));
    await expect(submitForGrading('s', [new File(['x'], 'a.pdf')])).rejects.toThrow('a.pdf is not a UTF-8 text file');
  });
});

describe('course on every request', () => {
  it('adds the current course to reads, grades and settings', async () => {
    stubFetch(async () => Response.json([]));
    const { setCourse } = await import('../state/course');
    setCourse('course-a');
    await getResults();
    expect(lastCall()[0]).toContain('&course_id=course-a');
    await reviewResult('s1', 80, '');
    expect(lastCall()[0]).toContain('/results/s1/review?course_id=course-a');
    await getAssessmentAgentConfig();
    expect(lastCall()[0]).toContain('/agent-config?course_id=course-a');
    await importLabAsAssignment('lab4');
    expect(lastCall()[0]).toContain('/assignments/import/lab4?course_id=course-a');
    setCourse('csc580');
  });

  it('sends the course as a form field when submitting files', async () => {
    stubFetch(async () => Response.json(record('alex_morgan', 90)));
    const { setCourse } = await import('../state/course');
    setCourse('course-a');
    await submitForGrading('alex_morgan', [new File(['x'], 'a.py')]);
    expect((lastCall()[1].body as FormData).get('course_id')).toBe('course-a');
    setCourse('csc580');
  });
});
