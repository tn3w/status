import { findWorking } from './checks.js';
import { services } from './services.js';

const api = 'https://api.globalping.io/v1/measurements';
const countries = ['DE', 'GB', 'US', 'BR', 'ZA', 'IN', 'JP', 'AU'];
const targets = services.filter(({ world }) => world);

const start = async (service, token) => {
  const { id, url, world } = service;
  const target = service.find ? await findWorking(service) : new URL(world, url);
  const { hostname, pathname, search } = target;
  const query = search ? { query: search.slice(1) } : {};
  const response = await fetch(api, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'http', target: hostname,
      locations: countries.map((country) => ({ country, tags: ['eyeball-network'] })),
      measurementOptions: {
        protocol: 'HTTP2',
        request: { method: 'HEAD', path: pathname, ...query },
      },
    }),
  });
  if (!response.ok) throw new Error(`Globalping: ${await response.text()}`);
  return [id, (await response.json()).id];
};

export const startProbes = async (token) =>
  Object.fromEntries(await Promise.all(targets.map((target) => start(target, token))));

const withoutLookup = ({ total, dns }) => total - (dns ?? 0);

export const toRun = (results) => {
  const finished = results.filter(({ result }) => result.status !== 'in-progress');
  const reached = finished.filter(({ result }) => result.resolvedAddress);
  return Object.fromEntries((reached.length ? reached : finished).map(({ probe, result }) =>
    [probe.country, result.statusCode === 200 ? withoutLookup(result.timings) : null]));
};

const collect = async ([id, measurement]) => {
  const response = await fetch(`${api}/${measurement}`);
  if (!response.ok) throw new Error(`Globalping answered ${response.status}`);
  return [id, toRun((await response.json()).results)];
};

export const collectProbes = async (measurements) =>
  Object.fromEntries(await Promise.all(Object.entries(measurements).map(collect)));
