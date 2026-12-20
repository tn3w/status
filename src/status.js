import { failed } from './checks.js';
import { services } from './services.js';
import { latest, values } from './store.js';

const uptime = (periods, id) => {
  const counts = periods.map((period) => period[id]).filter(Boolean);
  const total = counts.reduce((sum, [, all]) => sum + all, 0);
  const ok = counts.reduce((sum, [good]) => sum + good, 0);
  return total ? Math.floor((ok / total) * 1e5) / 1e3 : null;
};

const state = (current, previous) => {
  if (current === undefined) return 'unknown';
  if (!failed(current)) return 'up';
  return failed(previous) ? 'down' : 'unsure';
};

const publicIncidents = async (db, site) => {
  const { results } = await db.prepare(
    'SELECT service, start, end, cause FROM incidents WHERE site = ? ORDER BY start DESC LIMIT 200',
  ).bind(site).all();
  return results;
};

export const buildStatus = async (db, site, now) => {
  const [checks, hours, days, server, incidents] = await Promise.all([
    db.prepare(`SELECT time, data FROM samples WHERE site = ? AND kind = 'minute'
      ORDER BY time DESC LIMIT 2`).bind(site).all(),
    values(db, site, 'hour', now - 86400, now),
    values(db, site, 'day', now - 90 * 86400, now),
    latest(db, site, 'server'),
    publicIncidents(db, site),
  ]);
  const [current = {}, previous = {}] = checks.results.map(({ data }) => JSON.parse(data));

  return {
    site,
    checked: checks.results[0]?.time ?? null,
    services: services.filter((service) => service.site === site).map((
      { id, name, url, browser = null }) => ({
      id, name, url, browser,
      state: state(current[id], previous[id]),
      problem: failed(current[id]) ? current[id] : null,
      response_ms: failed(current[id]) ? null : current[id] ?? null,
      uptime_24h: uptime(hours, id),
      uptime_90d: uptime(days, id),
    })),
    data: server?.data.data ?? {},
    incidents,
  };
};
