export const sum = (values) => values.reduce((total, value) => total + value, 0);

export const at = (values, share) => {
  const sorted = values.filter(Number.isFinite).toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? null;
};

export const middle = (values) => at(values, 0.5);

export const entriesByTime = (samples) => Object.entries(samples ?? {})
  .map(([time, data]) => [Number(time), data]).sort(([a], [b]) => a - b);

export const addUp = (groups) => {
  const total = {};
  for (const group of groups) {
    for (const [key, count] of Object.entries(group ?? {})) total[key] = (total[key] ?? 0) + count;
  }
  return total;
};

export const bucketChecks = (minutes, id, seconds) => {
  const buckets = new Map();
  for (const [time, checks] of minutes) {
    const start = time - (time % seconds);
    if (!buckets.has(start)) buckets.set(start, []);
    if (checks[id] !== undefined) buckets.get(start).push(checks[id]);
  }
  return [...buckets].map(([time, results]) => ({
    time, median: middle(results), slow: at(results, 0.95),
    failures: results.filter((result) => typeof result === 'string').length,
  }));
};
