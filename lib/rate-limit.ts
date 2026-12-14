// Best-effort per-key rate limiter, same approach as the CRM sync and
// scan routes: an in-memory map that only bounds abuse within a
// single serverless instance/process — it is NOT a distributed rate
// limiter. Extracted in Step 3 so the order routes share one
// implementation instead of copying the CRM route's.

export interface RateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  /** Injectable clock for tests. */
  now?: () => number;
}

export interface RateLimiter {
  /** Returns true when this call exceeds the limit for the key. */
  isRateLimited: (key: string) => boolean;
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const now = options.now ?? Date.now;
  const buckets = new Map<string, { count: number; windowStart: number }>();
  let lastBucketSweep = 0;

  // Evict expired buckets so the map cannot grow unboundedly with one
  // entry per user who ever ordered. Sweeps at most once a minute
  // unless the map gets large, in which case it sweeps immediately.
  function evictStaleBuckets(currentTime: number): void {
    if (currentTime - lastBucketSweep < 60 * 1000 && buckets.size <= 1024) {
      return;
    }
    lastBucketSweep = currentTime;
    for (const [key, bucket] of buckets) {
      if (currentTime - bucket.windowStart > options.windowMs) {
        buckets.delete(key);
      }
    }
  }

  return {
    isRateLimited(key: string): boolean {
      const currentTime = now();
      evictStaleBuckets(currentTime);
      const bucket = buckets.get(key);

      if (!bucket || currentTime - bucket.windowStart > options.windowMs) {
        buckets.set(key, { count: 1, windowStart: currentTime });
        return false;
      }

      bucket.count += 1;
      return bucket.count > options.maxRequests;
    },
  };
}
