import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

const afterMock = vi.fn();
vi.mock('next/server', () => ({
  after: (callback: () => Promise<void>) => afterMock(callback),
}));

import { scheduleGoHighLevelSync } from '@/lib/gohighlevel-schedule';

const ENV_KEYS = ['GOHIGHLEVEL_API_KEY', 'GOHIGHLEVEL_LOCATION_ID'] as const;
const originalEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

describe('scheduleGoHighLevelSync', () => {
  beforeEach(() => {
    afterMock.mockReset();
    for (const key of ENV_KEYS) delete process.env[key];
  });

  afterAll(() => {
    for (const key of ENV_KEYS) {
      const value = originalEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('no-ops (schedules nothing) when GoHighLevel is unconfigured', () => {
    const task = vi.fn(async () => {});
    scheduleGoHighLevelSync(task);
    expect(afterMock).not.toHaveBeenCalled();
    expect(task).not.toHaveBeenCalled();
  });

  it('after() callback returns a promise that awaits the task', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let taskDone = false;
    const task = vi.fn(async () => {
      await gate;
      taskDone = true;
    });

    scheduleGoHighLevelSync(task);
    expect(afterMock).toHaveBeenCalledTimes(1);
    const callback = afterMock.mock.calls[0][0] as () => Promise<void>;

    const returned = callback();
    // The callback must hand Next.js a promise (not undefined),
    // and that promise must not settle before the task does.
    expect(returned).toBeInstanceOf(Promise);
    let settled = false;
    void returned.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(task).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);
    expect(taskDone).toBe(false);

    release();
    await returned;
    expect(taskDone).toBe(true);
    expect(settled).toBe(true);
  });

  it('after() callback promise resolves even when the task rejects', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';

    scheduleGoHighLevelSync(async () => {
      throw new Error('crm down');
    });
    const callback = afterMock.mock.calls[0][0] as () => Promise<void>;
    await expect(callback()).resolves.toBeUndefined();
  });
});
