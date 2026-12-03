import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.stubEnv('VITE_CURRICULUM_URL', 'http://curriculum.test');
  vi.stubEnv('VITE_ASSESSMENT_URL', 'http://assessment.test');
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ content: 'c', customized: false, updated_at: null })));
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const calls = () => vi.mocked(fetch).mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method ?? 'GET'} ${String(url)}`);

describe('agent configuration files', () => {
  it('lists every agent, and only the instructor-side ones can be edited', async () => {
    const { AGENT_FILES } = await import('./agentFiles');
    expect(AGENT_FILES.map(a => a.id)).toEqual(['curriculum', 'critique', 'assessment', 'lab-companion', 'guardian', 'participant']);
    expect(AGENT_FILES.filter(a => a.save && a.reset).map(a => a.id)).toEqual(['curriculum', 'critique', 'assessment']);
  });

  it('reads, saves and resets through the agent that owns the file, for the current course', async () => {
    const { AGENT_FILES } = await import('./agentFiles');
    const critique = AGENT_FILES[1];
    await critique.load();
    await critique.save!('new text');
    await critique.reset!();
    const url = 'http://curriculum.test/agent-configs/critique?course_id=csc580';
    expect(calls()).toEqual([`GET ${url}`, `PUT ${url}`, `DELETE ${url}`]);
  });

  it('resetting the grader also clears the old standing preferences', async () => {
    const { AGENT_FILES } = await import('./agentFiles');
    await AGENT_FILES[2].reset!();
    expect(calls()[0]).toContain('DELETE http://assessment.test/agent-config-file?course_id=csc580');
    expect(calls()[1]).toContain('PUT http://assessment.test/assignments/');
  });

  it('shows a student agent without calling anything', async () => {
    const { AGENT_FILES } = await import('./agentFiles');
    const guardian = await AGENT_FILES[4].load();
    expect(guardian.content).toContain('Read-only copy');
    expect(calls()).toEqual([]);
  });
});

describe('grading what students handed in', () => {
  it('asks batch by batch until nothing is waiting, skipping what failed', async () => {
    const batches = [
      { graded: [{}], failed: [{ submission_id: 'bad', student_id: 'b', error: 'x' }], remaining: 1 },
      { graded: [{}], failed: [], remaining: 0 },
    ];
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(batches.shift())));
    const { gradeAllPending } = await import('./assessment');
    const progress = vi.fn();
    const out = await gradeAllPending(progress);
    expect(out.graded).toBe(2);
    expect(out.failed).toHaveLength(1);
    expect(progress).toHaveBeenLastCalledWith(2, 0);
    expect(calls()[1]).toContain('skip=bad');
  });

  it('stops rather than looping if a batch makes no progress', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ graded: [], failed: [], remaining: 5 })));
    const { gradeAllPending } = await import('./assessment');
    expect((await gradeAllPending()).graded).toBe(0);
    expect(calls()).toHaveLength(1);
  });
});
