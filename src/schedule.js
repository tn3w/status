import { incidentChanges, runChecks } from './checks.js';
import { collectProbes, startProbes } from './globalping.js';
import { sites, splitResults } from './services.js';
import { summariseChecks, summariseWorld } from './statistics.js';
import { latest, removeOld, save, savePage, values } from './store.js';
import { fetchTraffic } from './traffic.js';

const hour = 3600;
const day = 86400;
const startOf = (time, length) => time - (time % length);
const forSites = (job) => Promise.all(sites.map(job));

const cause = async (db, site, time, problem) => {
  const server = await latest(db, site, 'server');
  const silent = server && time - server.data.sent > 150;
  return silent ? 'server offline' : problem;
};

const updateIncidents = async (db, site, time, current) => {
  const [previous] = await values(db, site, 'minute', time - 60, time);
  if (!previous) return;

  const { results } = await db.prepare(
    'SELECT service FROM incidents WHERE site = ? AND end IS NULL').bind(site).all();
  const open = new Set(results.map(({ service }) => service));
  const { started, ended } = incidentChanges(current, previous, open);

  for (const id of started) {
    await db.prepare('INSERT INTO incidents (site, service, start, cause) VALUES (?, ?, ?, ?)')
      .bind(site, id, time - 60, await cause(db, site, time, previous[id])).run();
  }
  for (const id of ended) {
    await db.prepare('UPDATE incidents SET end = ? WHERE site = ? AND service = ? AND end IS NULL')
      .bind(time - 60, site, id).run();
  }
};

export const checkEverything = async ({ DB }, time) => {
  const results = splitResults(await runChecks(time));
  await save(DB, 'minute', time, results);
  await forSites((site) => updateIncidents(DB, site, time, results[site]));
};

const summarise = (db, kind, start, length) => forSites(async (site) => {
  const checks = await values(db, site, 'minute', start, start + length);
  await save(db, kind, start, { [site]: summariseChecks(checks) });
});

const finishProbes = async (db, time) => {
  const pending = await latest(db, 'all', 'pending');
  if (pending?.time !== time - 60) return;

  await save(db, 'probe', pending.time, splitResults(await collectProbes(pending.data)));
  const start = startOf(pending.time, hour);
  await forSites(async (site) => {
    const runs = await values(db, site, 'probe', start, start + hour);
    await save(db, 'world', start, { [site]: summariseWorld(runs) });
  });
};

const updateTraffic = async (env, kind, start, length) =>
  save(env.DB, kind, start, await fetchTraffic(env, start, length));

const buildDayPage = (db, now) => forSites((site) => savePage(db, site, '24h', now, [
  ['minute', 'minute', day],
  ['world', 'probe', day], ['traffic', 'traffic-hour', day], ['day', 'day', 90 * day],
]));

const buildMonthPage = (db, now) => forSites((site) => savePage(db, site, '30d', now, [
  ['hour', 'hour', 30 * day], ['world', 'world', 30 * day],
  ['traffic', 'traffic-day', 30 * day],
]));

const everyFiveMinutes = [
  async ({ DB, GLOBALPING_TOKEN }, time) => {
    if (time % 600 >= 60) return;
    await save(DB, 'pending', time, { all: await startProbes(GLOBALPING_TOKEN) });
  },
  ({ DB }, time) => finishProbes(DB, time),
  ({ DB }, time) => summarise(DB, 'day', startOf(time - 600, day), day),
  ({ DB }, time) => summarise(DB, 'hour', startOf(time - 300, hour), hour),
  ({ DB }, time) => buildDayPage(DB, time),
];

const everyHour = {
  12: (env, time) => updateTraffic(env, 'traffic-hour', startOf(time - hour, hour), hour),
  17: (env, time) => updateTraffic(env, 'traffic-day', startOf(time - day, day), day),
  28: ({ DB }, time) => buildMonthPage(DB, time),
  41: ({ DB }, time) => removeOld(DB, [...sites, 'all'], time,
    { minute: 30, server: 1, probe: 365, pending: 1 }),
};

export const runJobs = async (env, time) => {
  const minute = Math.floor(time / 60) % 60;
  const jobs = [everyFiveMinutes[minute % 5], everyHour[minute]].filter(Boolean);
  const results = await Promise.allSettled(jobs.map(async (job) => job(env, time)));

  for (const { reason } of results) if (reason) console.error(reason);
};
