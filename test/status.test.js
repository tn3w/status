import assert from 'node:assert/strict';
import { test } from 'node:test';
import { incidentChanges, runParts } from '../src/checks.js';
import { toRun } from '../src/globalping.js';
import worker, { parseRange } from '../src/index.js';
import { answerMcp } from '../src/mcp.js';
import { services, splitReport, splitResults } from '../src/services.js';
import { percentile, summariseChecks, summariseWorld } from '../src/statistics.js';
import { foldSmall, toSite } from '../src/traffic.js';

test('an incident needs two failures to start and two successes to end', () => {
  const none = new Set();
  const open = new Set(['ip']);
  assert.deepEqual(incidentChanges({ ip: 'timeout' }, { ip: 30 }, none).started, []);
  assert.deepEqual(incidentChanges({ ip: 'timeout' }, { ip: 'timeout' }, none).started, ['ip']);
  assert.deepEqual(incidentChanges({ ip: 'timeout' }, { ip: 'timeout' }, open).started, []);
  assert.deepEqual(incidentChanges({ ip: 30 }, { ip: 'timeout' }, open).ended, []);
  assert.deepEqual(incidentChanges({ ip: 0 }, { ip: 0 }, open).ended, ['ip']);
});

test('a service with several parts fails if one of them fails', async (context) => {
  context.mock.method(globalThis, 'fetch', async (url) =>
    new Response('', { status: url.pathname === '/broken' ? 503 : 200 }));
  const part = (path) => ({ url: `https://example.org${path}` });
  assert.equal(await runParts({ parts: [part('/'), part('/broken')] }, 1), 'status 503');
  const time = await runParts({ parts: [part('/'), part('/other')] }, 1);
  assert.equal(typeof time, 'number');
});

test('a strict service gets no unknown parameter', async (context) => {
  const fetched = [];
  context.mock.method(globalThis, 'fetch', async (url) => {
    fetched.push(String(url));
    return new Response('', { status: 200 });
  });
  const service = { url: 'https://example.org/', strict: true };
  for (const time of [0, 60]) await runParts(service, time);
  assert.deepEqual(fetched, ['https://example.org/?&', 'https://example.org/?&&']);
});

test('a found address is checked without the cache trick', async (context) => {
  const fetched = [];
  context.mock.method(globalThis, 'fetch', async (url) => {
    fetched.push(String(url));
    return new Response('', { status: 200 });
  });
  const service = { find: async () => 'https://example.org/cover.avif' };
  assert.equal(typeof await runParts(service, 1), 'number');
  assert.deepEqual(fetched, ['https://example.org/cover.avif']);
});

test('a found address without content is replaced by another one', async (context) => {
  const answers = [404, 503, 200];
  context.mock.method(globalThis, 'fetch', async () =>
    new Response('', { status: answers.shift() }));
  let found = 0;
  const service = { find: async () => `https://example.org/${found++}.avif` };
  assert.equal(typeof await runParts(service, 1), 'number');
  assert.equal(found, 3);
});

test('covers of other books do not hide an outage', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  const service = { find: async () => 'https://example.org/cover.avif' };
  assert.equal(await runParts(service, 1), 'status 503');
});

test('failed checks count for uptime but not for response times', () => {
  const rows = [{ ip: 10 }, { ip: 30 }, { ip: 'timeout' }, { ip: 20 }];
  assert.deepEqual(summariseChecks(rows), { ip: [3, 4, 20, 30, 30] });
  assert.equal(percentile([], 0.5), null);
});

test('runs are summarised by service and country', () => {
  const runs = [{ ip: { DE: 50, US: null } }, { ip: { DE: 90 } }];
  assert.deepEqual(summariseWorld(runs), { ip: { DE: [2, 2, 50, 90], US: [0, 1, null, null] } });
});

const resolvedAddress = '192.0.2.1';
const noLookup = {
  probe: { country: 'IN' }, result: { status: 'failed', resolvedAddress: null },
};

test('slow or failed name lookups of the tester do not count', () => {
  const slow = { probe: { country: 'GB' }, result: {
    status: 'finished', statusCode: 200, resolvedAddress, timings: { total: 5199, dns: 5133 } } };
  const timeout = { probe: { country: 'US' }, result: { status: 'failed', resolvedAddress } };
  assert.deepEqual(toRun([slow, timeout, noLookup]), { GB: 66, US: null });
});

test('a name that nobody can look up is a failure', () => {
  assert.deepEqual(toRun([noLookup]), { IN: null });
});

test('a run keeps only the country and the time', () => {
  const results = [
    { probe: { country: 'DE', city: 'Berlin' }, result: {
      status: 'finished', statusCode: 200, resolvedAddress, timings: { total: 50, dns: 0 } } },
    { probe: { country: 'US' },
      result: { status: 'finished', statusCode: 503, resolvedAddress, timings: {} } },
    { probe: { country: 'JP' }, result: { status: 'in-progress' } },
  ];
  assert.deepEqual(toRun(results), { DE: 50, US: null });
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

test('cached data is counted in bytes, small groups are folded by requests', () => {
  const groups = [
    { count: 50, sum: { edgeResponseBytes: 900 }, dimensions: { key: 'hit' } },
    { count: 3, sum: { edgeResponseBytes: 5000 }, dimensions: { key: 'stale' } },
  ];
  const zone = { status: [], cache: groups, country: [], protocol: [], browser: [], bot: [] };
  const all = [{ count: 53, avg: { sampleInterval: 1 }, sum: { edgeResponseBytes: 5900 } }];
  const site = toSite({ ...zone, all, origin: [] });
  assert.deepEqual(site.cache, { hit: 50, other: 3 });
  assert.deepEqual(site.cache_bytes, { hit: 900, other: 5000 });
});

test('response times come only from requests the server answered', () => {
  const all = [{ count: 9, avg: { sampleInterval: 1 }, sum: { edgeResponseBytes: 5 } }];
  const groups = { status: [], cache: [], country: [], protocol: [], browser: [], bot: [] };
  const quantiles = {
    originResponseDurationMsP50: 120, originResponseDurationMsP95: 170,
    originResponseDurationMsP99: 290,
  };
  assert.deepEqual(toSite({ ...groups, all, origin: [{ quantiles }] }).origin_ms, [120, 170, 290]);
  assert.deepEqual(toSite({ ...groups, all, origin: [] }).origin_ms, [null, null, null]);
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

test('a host name with a trailing dot is redirected to the same page', async () => {
  const answer = await worker.fetch(new Request('https://status.shlf.bid./docs?a=1'));
  assert.equal(answer.status, 308);
  assert.equal(answer.headers.get('Location'), 'https://status.shlf.bid/docs?a=1');
});

test('every service has its own id', () => {
  assert.equal(new Set(services.map(({ id }) => id)).size, services.length);
});

test('each site only gets its own services and data', () => {
  assert.deepEqual(splitResults({ ip: 1, api: 2 }),
    { 'tn3w.dev': { ip: 1 }, 'shlf.bid': { api: 2 } });
  assert.deepEqual(splitReport({ sent: 9, data: { rdns: 1, crawl: 2 } }), {
    'tn3w.dev': { sent: 9, data: { rdns: 1 } }, 'shlf.bid': { sent: 9, data: { crawl: 2 } },
  });
});

test('the MCP server lists its tools and asks the API', async () => {
  const asked = [];
  const askApi = async (path) => {
    asked.push(path);
    return path === 'day/9x' ? new Response('bad', { status: 400 }) : new Response('{}');
  };
  const post = async (message) => {
    const body = JSON.stringify({ jsonrpc: '2.0', ...message });
    const request = new Request('https://status.shlf.bid/mcp', { method: 'POST', body });
    return answerMcp(request, 'shlf.bid', askApi);
  };
  const call = async (name, input) => (await post(
    { id: 1, method: 'tools/call', params: { name, arguments: input } })).json();

  const { result } = await (await post({ id: 0, method: 'initialize', params: {} })).json();
  assert.equal(result.serverInfo.name, 'status.shlf.bid');
  assert.equal((await post({ method: 'notifications/initialized' })).status, 202);
  assert.equal((await (await post({ id: 1, method: 'tools/list' })).json()).result.tools.length, 2);
  assert.equal((await call('get_status')).result.isError, false);
  assert.equal((await call('get_history', { kind: 'day', range: '9x' })).result.isError, true);
  assert.equal((await call('get_history', { kind: 'server', range: '1d' })).error.code, -32602);
  assert.deepEqual(asked, ['status', 'day/9x']);
});

test('the start page is markdown for programs that ask for it', async () => {
  const statement = { bind: () => statement, all: async () => ({ results: [] }), first: async () => null };
  const env = { DB: { prepare: () => statement }, ASSETS: { fetch: async () => new Response('html') } };
  const ask = (path, Accept) =>
    worker.fetch(new Request(`https://status.shlf.bid${path}`, { headers: { Accept } }), env);

  const asked = [
    ['/', 'text/markdown, text/html, */*'], ['/index.md', '*/*'],
    ['/.md', '*/*'],
    ['/markdown/', '*/*'], ['/markdown/index.md', '*/*'],
  ];
  for (const [path, accept] of asked) {
    const answer = await ask(path, accept);
    assert.equal(answer.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
    assert.match(await answer.text(), /^# Status of shlf\.bid\n[^]*\| \[Website\]\(https:/);
  }
  assert.equal(await (await ask('/', 'text/html')).text(), 'html');

  for (const path of ['/markdown/docs', '/docs.md']) {
    const docs = await ask(path, '*/*');
    assert.equal(docs.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
    assert.equal(await docs.text(), 'html');
  }
  for (const path of ['/markdown/unknown', '/unknown.md']) {
    const unknown = await ask(path, '*/*');
    assert.notEqual(unknown.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  }
});
