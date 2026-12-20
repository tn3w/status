import assert from 'node:assert/strict';
import { test } from 'node:test';
import { incidentChanges } from '../src/checks.js';
import { toProbe } from '../src/globalping.js';
import { parseRange } from '../src/index.js';
import { services, splitReport, splitResults } from '../src/services.js';
import { percentile, summariseChecks, summariseWorld } from '../src/statistics.js';
import { foldSmall } from '../src/traffic.js';

test('an incident needs two failures to start and two successes to end', () => {
  const none = new Set();
  const open = new Set(['ip']);
  assert.deepEqual(incidentChanges({ ip: 'timeout' }, { ip: 30 }, none).started, []);
  assert.deepEqual(incidentChanges({ ip: 'timeout' }, { ip: 'timeout' }, none).started, ['ip']);
  assert.deepEqual(incidentChanges({ ip: 'timeout' }, { ip: 'timeout' }, open).started, []);
  assert.deepEqual(incidentChanges({ ip: 30 }, { ip: 'timeout' }, open).ended, []);
  assert.deepEqual(incidentChanges({ ip: 0 }, { ip: 0 }, open).ended, ['ip']);
});

test('failed checks count for uptime but not for response times', () => {
  const rows = [{ ip: 10 }, { ip: 30 }, { ip: 'timeout' }, { ip: 20 }];
  assert.deepEqual(summariseChecks(rows), { ip: [3, 4, 20, 30, 30] });
  assert.equal(percentile([], 0.5), null);
});

test('probes are grouped by service and country', () => {
  const timings = { total: 50, dns: 10, tcp: 5, tls: 5, firstByte: 25, download: 5 };
  const runs = [
    { ip: [{ country: 'DE', timings }, { country: 'US', timings: null }] },
    { ip: [{ country: 'DE', timings: { ...timings, total: 90 } }] },
  ];
  const { ip } = summariseWorld(runs);
  assert.deepEqual([ip.DE.ok, ip.DE.total, ip.DE.p50, ip.DE.p95], [2, 2, 50, 90]);
  assert.deepEqual([ip.US.ok, ip.US.total, ip.US.p50], [0, 1, null]);
});

test('a probe keeps only its country and times', () => {
  const probe = toProbe({
    probe: { country: 'DE', city: 'Berlin', network: 'Example', latitude: 1 },
    result: { statusCode: 503, rawBody: 'x', resolvedAddress: '192.0.2.1', timings: {} },
  });
  assert.deepEqual(probe, { country: 'DE', timings: null });
});

test('small groups are folded into other, status codes are not', () => {
  const groups = [
    { count: 50, dimensions: { key: 'DE' } },
    { count: 3, dimensions: { key: 'FR' } },
    { count: 4, dimensions: { key: 'IT' } },
  ];
  assert.deepEqual(foldSmall(groups, 'country'), { DE: 50, other: 7 });
  assert.deepEqual(foldSmall(groups, 'status'), { DE: 50, FR: 3, IT: 4 });
});

test('ranges are limited', () => {
  const day = 86400;
  assert.deepEqual(parseRange('hour', '30d', 100 * day), [70 * day, 100 * day + 1]);
  assert.equal(parseRange('minute', '2d', 100 * day), null);
  assert.equal(parseRange('hour', '0d', 100 * day), null);
  assert.equal(parseRange('hour', '2026-99-99', 0), null);
  assert.equal(parseRange('hour', '2026-02-31', 0), null);
  assert.deepEqual(parseRange('hour', '1970-01-02', 0), [day, 2 * day]);
});

test('every service has its own id', () => {
  assert.equal(new Set(services.map(({ id }) => id)).size, services.length);
});

test('each site only gets its own services and data', () => {
  assert.deepEqual(splitResults({ ip: 1, search: 2 }),
    { 'tn3w.dev': { ip: 1 }, 'shlf.bid': { search: 2 } });
  assert.deepEqual(splitReport({ sent: 9, data: { rdns: 1, crawl: 2 } }), {
    'tn3w.dev': { sent: 9, data: { rdns: 1 } }, 'shlf.bid': { sent: 9, data: { crawl: 2 } },
  });
});
