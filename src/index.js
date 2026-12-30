import { statusPage, wantsMarkdown } from './markdown.js';
import { answerMcp } from './mcp.js';
import { checkEverything, runJobs } from './schedule.js';
import { sites, splitReport } from './services.js';
import { buildStatus } from './status.js';
import { latest, rangeAsJson, save } from './store.js';

const day = 86400;
const longest = {
  minute: 1, probe: 7, world: 90, hour: 90, day: 3650,
  'traffic-hour': 30, 'traffic-day': 365,
};
const now = () => Math.floor(Date.now() / 1000);

const json = (body, maxAge, status = 200) => new Response(
  typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': status === 200 ? `public, max-age=${maxAge}` : 'no-store',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  });

const problem = (status, code, message) => json({ error: code, message }, 0, status);

export const parseRange = (kind, range, time) => {
  const [, days] = range.match(/^(\d{1,4})d$/) ?? [];
  if (days) {
    const valid = Number(days) >= 1 && Number(days) <= longest[kind];
    return valid ? [time - days * day, time + 1] : null;
  }
  if (!/^\d{4}-\d\d-\d\d$/.test(range)) return null;
  const start = Date.parse(`${range}T00:00:00Z`) / 1000;
  const exists = start && new Date(start * 1000).toISOString().startsWith(range);
  return exists ? [start, start + day] : null;
};

const answerSamples = async (db, site, kind, range) => {
  if (!Object.hasOwn(longest, kind)) {
    return problem(404, 'unknown_path', 'See /docs for all requests');
  }
  if (range === 'latest') return json(await latest(db, site, kind), 30);

  const period = parseRange(kind, range, now());
  if (!period) {
    return problem(400, 'bad_range',
      `Use "latest", a date like 2026-12-31 or 1d to ${longest[kind]}d`);
  }
  return json(await rangeAsJson(db, site, kind, ...period), 300);
};

const answerPage = async (db, site, name) => {
  const row = await db.prepare(
    'SELECT data FROM samples WHERE site = ? AND kind = ? AND time = 0').bind(site, `page-${name}`).first();
  return row ? json(row.data, 120) : problem(404, 'not_found', 'Use 24h or 30d');
};

const answerApi = async (path, site, db) => {
  const [kind, range = '', ...rest] = path.split('/');
  if (rest.length) return problem(404, 'unknown_path', 'See /docs for all requests');
  if (kind === 'status' && !range) return json(await buildStatus(db, site, now()), 30);
  if (kind === 'page') return answerPage(db, site, range);
  return answerSamples(db, site, kind, range);
};

const cached = async (request, context, answer) => {
  const { origin, pathname } = new URL(request.url);
  const key = new Request(origin + pathname);
  const known = await caches.default.match(key);
  if (known) return known;

  const response = await answer();
  if (response.ok) context.waitUntil(caches.default.put(key, response.clone()));
  return response;
};

const receiveHeartbeat = async (request, env) => {
  if (request.headers.get('Authorization') !== `Bearer ${env.HEARTBEAT_TOKEN}`) {
    return problem(401, 'unauthorized', 'Only the server may send this');
  }
  const sent = now();
  const report = splitReport({ sent, data: await request.json() });
  await save(env.DB, 'server', sent - (sent % 300), report);
  return new Response(null, { status: 204 });
};

const siteOf = (hostname) =>
  sites.find((site) => hostname === `status.${site}`) ?? sites[0];

const skill = '/.well-known/agent-skills/status-check/SKILL.md';

const fill = (text, hostname) => {
  const site = siteOf(hostname);
  return text.replaceAll('{{host}}', hostname).replaceAll('{{site}}', site)
    .replaceAll('{{server_name}}', `${site.split('.').reverse().join('.')}/status`);
};

const sha256 = async (text) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return new Uint8Array(digest).toHex();
};

const skillDigest = async (url, env) => {
  const asset = await env.ASSETS.fetch(new URL(skill, url));
  return sha256(fill(await asset.text(), new URL(url).hostname));
};

const answerAsset = async (request, env) => {
  const asset = await env.ASSETS.fetch(request);
  if (!asset.ok) return asset;

  const text = fill(await asset.text(), new URL(request.url).hostname);
  const headers = new Headers(asset.headers);
  headers.delete('ETag');
  if (!text.includes('{{skill_digest}}')) return new Response(text, { headers });

  const digest = await skillDigest(request.url, env);
  return new Response(text.replace('{{skill_digest}}', digest), { headers });
};

const answerMarkdown = async (request, env) => {
  const { hostname, pathname } = new URL(request.url);
  const text = pathname.endsWith('/docs')
    ? await (await answerAsset(new Request(new URL('/llms.txt', request.url)), env)).text()
    : statusPage(await buildStatus(env.DB, siteOf(hostname), now()), hostname);
  return new Response(text, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'private, max-age=30',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
      Vary: 'Accept',
    },
  });
};

const withoutTrailingDot = (address) => {
  const url = new URL(address);
  url.hostname = url.hostname.replace(/\.$/, '');
  return url.href;
};

export default {
  async fetch(request, env, context) {
    const { hostname, pathname } = new URL(request.url);
    if (hostname.endsWith('.')) {
      return Response.redirect(withoutTrailingDot(request.url), 308);
    }
    if (pathname === '/api/heartbeat' && request.method === 'POST') {
      return receiveHeartbeat(request, env);
    }
    if (pathname === '/mcp') {
      const site = siteOf(hostname);
      return answerMcp(request, site, (path) => answerApi(path, site, env.DB));
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      return problem(405, 'method_not_allowed', 'Use GET');
    }
    const page = pathname.replace(/^\/markdown(?=\/)/, '');
    const isPage = ['/', '/docs'].includes(page);
    const isMarkdown = page !== pathname || wantsMarkdown(request);
    if (page === '/index.md' || (isPage && isMarkdown)) {
      return answerMarkdown(request, env);
    }
    if (!pathname.startsWith('/api/')) return answerAsset(request, env);
    return cached(request, context, () => answerApi(pathname.slice(5), siteOf(hostname), env.DB));
  },

  scheduled({ cron, scheduledTime }, env) {
    const time = Math.floor(scheduledTime / 60_000) * 60;
    return cron === '* * * * *' ? checkEverything(env, time) : runJobs(env, time);
  },
};
