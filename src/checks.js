import { services } from './services.js';

const headers = { 'User-Agent': 'tn3w-status/1.0 (+https://status.tn3w.dev)' };

const address = ({ check, url, cached }, time) => {
  const target = new URL(check ?? url);
  if (!cached) target.searchParams.set('check', time);
  return target;
};

const verdict = async (response, { contains, challenge }) => {
  if (challenge) {
    const challenged = response.headers.get('cf-mitigated') === 'challenge';
    return challenged ? null : 'no challenge';
  }
  if (response.status !== 200) return `status ${response.status}`;
  if (contains && !(await response.text()).includes(contains)) return 'wrong content';
  return null;
};

const run = async (service, time) => {
  const started = Date.now();
  try {
    const response = await fetch(address(service, time), {
      method: service.contains ? 'GET' : 'HEAD',
      headers, cache: service.cache, redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    const problem = await verdict(response, service);
    return problem ?? Date.now() - started;
  } catch (error) {
    return error.name === 'TimeoutError' ? 'timeout' : 'no connection';
  }
};

export const runParts = async (service, time) => {
  const parts = service.parts ?? [service];
  const results = await Promise.all(parts.map((part) => run(part, time)));
  return results.find(failed) ?? Math.max(...results);
};

export const runChecks = async (time) => {
  const results = await Promise.all(services.map((service) => runParts(service, time)));
  return Object.fromEntries(services.map(({ id }, index) => [id, results[index]]));
};

export const failed = (result) => typeof result === 'string';

export const incidentChanges = (current, previous, open) => {
  const ids = Object.keys(current);
  return {
    started: ids.filter((id) => failed(current[id]) && failed(previous[id]) && !open.has(id)),
    ended: ids.filter((id) => Number.isFinite(current[id]) && Number.isFinite(previous[id])
      && open.has(id)),
  };
};
