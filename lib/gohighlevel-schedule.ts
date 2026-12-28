// Schedule a GoHighLevel sync to run after the response is sent
// (Next.js `after`), so CRM latency/failure can never block or
// break signup, ordering, or admin actions — while still actually
// completing on serverless, where a bare fire-and-forget promise
// can be frozen/killed once the response returns.
//
// When GoHighLevel is not configured this is a complete no-op:
// nothing is scheduled and current behavior is preserved exactly.

import { after } from 'next/server';
import { isGoHighLevelConfigured } from './gohighlevel';

export function scheduleGoHighLevelSync(
  task: () => Promise<unknown>
): void {
  if (!isGoHighLevelConfigured()) return;
  // Return the promise so Next.js `after` actually awaits the
  // sync before freezing/killing the serverless invocation.
  // Sync helpers already return failures instead of throwing;
  // this catch is belt-and-braces so nothing escapes.
  const run = (): Promise<void> =>
    Promise.resolve()
      .then(task)
      .then(() => {})
      .catch(() => {});
  try {
    after(run);
  } catch {
    // Outside a request scope (e.g. unit tests calling the route
    // handler directly): run inline, still non-blocking.
    run();
  }
}
