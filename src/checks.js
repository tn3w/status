import { services } from './services.js';

const headers = { 'User-Agent': 'tn3w-status/1.0 (+https://status.tn3w.dev)' };

const address = ({ check, url, cached, strict }, time) => {
  const target = new URL(check ?? url);
  // Unknown parameters are refused, but extra & also get past the cache of an hour
  if (strict) target.search = '&'.repeat(time / 60 % 120 + 1);
  else if (!cached) target.searchParams.set('check', time);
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

export const findAddress = async (service) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    const found = await service.find();
    if (found) return new URL(found);
  }
  throw new Error('nothing found');
};

export const findWorking = async (service) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    const target = await findAddress(service);
    if ((await fetch(target, { method: 'HEAD', headers })).ok) return target;
  }
  throw new Error('nothing works');
};

const find = (service, time) =>
  (service.find ? findAddress(service) : address(service, time));

const once = async (service, time) => {
  try {
    const target = await find(service, time);
    const started = Date.now();
    const response = await fetch(target, {
      method: service.contains ? 'GET' : 'HEAD',
      headers, redirect: 'manual', signal: AbortSignal.timeout(10_000),
    });
    const problem = await verdict(response, service);
    return problem ?? Date.now() - started;
  } catch (error) {
    return error.name === 'TimeoutError' ? 'timeout' : 'no connection';
  }
};

const run = async (service, time) => {
  const tries = service.find ? 3 : 1;
  const isMissing = (result) => ['status 404', 'status 503'].includes(result);
  let result = await once(service, time);
  for (let attempt = 1; attempt < tries && isMissing(result); attempt++) {
    result = await once(service, time);
  }
  return result;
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
