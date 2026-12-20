import { failed } from './checks.js';

export const percentile = (values, share) => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? null;
};

const group = (rows) => {
  const groups = {};
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) (groups[key] ??= []).push(value);
  }
  return groups;
};

const mapValues = (object, change) =>
  Object.fromEntries(Object.entries(object).map(([key, value]) => [key, change(value)]));

export const summariseChecks = (rows) => mapValues(group(rows), (results) => {
  const times = results.filter((result) => !failed(result));
  return [times.length, results.length, ...[0.5, 0.95, 0.99].map((p) => percentile(times, p))];
});

const summariseProbes = (results) => {
  const answers = results.filter(({ timings }) => timings);
  const column = (name) => answers.map(({ timings }) => timings[name] ?? 0);
  const phases = ['dns', 'tcp', 'tls', 'firstByte', 'download'];
  return {
    ok: answers.length, total: results.length,
    ...Object.fromEntries(phases.map((name) => [name, percentile(column(name), 0.5)])),
    p50: percentile(column('total'), 0.5), p95: percentile(column('total'), 0.95),
  };
};

export const summariseWorld = (runs) => {
  const byService = group(runs);
  return mapValues(byService, (lists) =>
    mapValues(Object.groupBy(lists.flat(), ({ country }) => country), summariseProbes));
};
