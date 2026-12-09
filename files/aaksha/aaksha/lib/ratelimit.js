/** Fixed-window limiter per key. `hit` returns true when the caller is over the limit. */
export function createLimiter({ max = 20, windowMs = 60000, now = Date.now } = {}) {
  const hits = new Map();
  return {
    hit(key) {
      const t = now();
      if (hits.size > 5000) for (const [k, v] of hits) if (t - v.start >= windowMs) hits.delete(k);
      const e = hits.get(key);
      if (!e || t - e.start >= windowMs) { hits.set(key, { start: t, n: 1 }); return false; }
      e.n++; return e.n > max;
    },
  };
}
