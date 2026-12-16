// Public health payload for GET /api/health (uptime checks).
// No secrets, no database probe: this proves the deployment is
// serving, nothing more. Commit comes from Vercel's build env
// when present, truncated; absent locally.

export interface HealthPayload {
  status: 'ok';
  timestamp: string;
  version: string;
  commit: string | null;
}

type Env = Record<string, string | undefined>;

export function buildHealthPayload(
  env: Env = process.env,
  now: Date = new Date()
): HealthPayload {
  const commit =
    env.VERCEL_GIT_COMMIT_SHA?.trim() || env.GIT_COMMIT_SHA?.trim() || null;
  return {
    status: 'ok',
    timestamp: now.toISOString(),
    version: env.npm_package_version?.trim() || '0.1.0',
    commit: commit ? commit.slice(0, 12) : null,
  };
}
