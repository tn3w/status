import { chart, legend, sparkline } from './charts.js';
import { testConnection } from './connection.js';
import { element, find, table, withTooltip } from './dom.js';
import {
  bytes, clock, compact, country, dayName, duration, moment, ms, number, percent, uptime,
} from './format.js';
import { addUp, bucketChecks, entriesByTime, middle, sum } from './numbers.js';

const { site } = document.documentElement.dataset;
const pages = {};
let range = '24h';
let status;

const load = async (path) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
};

const now = () => Date.now() / 1000;
const nameOf = (id) => status.services.find((service) => service.id === id)?.name ?? id;
const label = (time) => (range === '24h' ? clock(time) : dayName(time));

const headlines = {
  up: 'Everything works', unsure: 'One check just failed', unknown: 'No fresh checks',
};

const overall = (states) =>
  ['down', 'unsure', 'unknown'].find((state) => states.includes(state)) ?? 'up';

const showHeadline = () => {
  const services = status.services;
  const age = now() - status.checked;
  const late = age > 600;
  const state = late ? 'unknown' : overall(services.map((service) => service.state));
  const down = services.filter((service) => service.state === 'down').map(({ name }) => name);
  find('#hero').dataset.state = state;
  find('#headline').textContent = state === 'down'
    ? `${down.length > 2 ? `${down.length} services are` : `${down.join(' and ')} is`} down`
      .replace(/ and (.*) is down/, ' and $1 are down')
    : headlines[state];
  find('#summary').textContent = status.checked
    ? `Checked ${duration(Math.max(0, age))} ago` : 'Not checked yet';
  find('#warning').hidden = !late;
  find('#warning').textContent = `These numbers are from ${moment(status.checked ?? now())}.`;
};

const dayState = ([ok, total]) => {
  if (total - ok < 2) return 'up';
  return total - ok < 15 ? 'unsure' : 'down';
};

const dayText = ([ok, total, median]) => {
  const share = percent(ok / total, 2);
  if (median === null && ok) return `${share} of ${number(total)} minutes with visitors`;
  return `${share} of ${number(total)} checks\n${ms(median)}`;
};

const dayBars = (days, id) => {
  const today = Math.floor(now() / 86400) * 86400;
  const bars = Array.from({ length: 90 }, (_, index) => today - (89 - index) * 86400);
  return element('div', { className: 'days' }, ...bars.map((time) => {
    const counts = days?.[time]?.[id];
    const state = counts ? dayState(counts) : 'unknown';
    return withTooltip(element('i', { data: { state } }),
      `${dayName(time)}\n${counts ? dayText(counts) : 'No data'}`);
  }));
};

const labels = { up: 'Works', unsure: 'Failed once', down: 'Down', unknown: 'No data' };

const showServices = () => {
  const page = pages['24h'];
  const minutes = entriesByTime(page?.minute);
  find('#services').replaceChildren(...status.services.map((service) => {
    const { id, name, url, state, problem, response_ms: time } = service;
    const line = bucketChecks(minutes, id, 900).map(({ median }) => median);
    const measured = Object.values(page?.day ?? {}).filter((day) => day[id]).length;
    return element('li', { data: { state } },
      element('a', { className: 'name', href: url }, name),
      dayBars(page?.day, id),
      element('div', { className: 'number month' }, uptime(service.uptime_90d),
        element('small', {}, `${measured} days`)),
      element('div', { className: 'spark' }, line.length > 1 ? sparkline(line) : ''),
      element('div', { className: 'number now' }, problem ?? ms(time),
        element('small', {}, labels[state])));
  }));
};

const responseSeries = (id) => {
  if (range === '24h') return bucketChecks(entriesByTime(pages['24h'].minute), id, 900);
  return entriesByTime(pages['30d'].hour).filter(([, hour]) => hour[id]).map(([time, hour]) => {
    const [ok, total, median, slow] = hour[id];
    return { time, median, slow, failures: total - ok };
  });
};

const showResponse = () => {
  const points = responseSeries(find('#response-service').value);
  find('#response').replaceChildren(chart({
    times: points.map(({ time }) => time), label: range === '24h' ? clock : moment, format: ms,
    series: [
      { name: 'Median', color: 'var(--one)', values: points.map(({ median }) => median) },
      { name: 'Slowest 5 %', color: 'var(--two)', values: points.map(({ slow }) => slow) },
    ],
    failures: points.map(({ failures }) => failures),
  }));
};

const phases = [
  ['Find the address (DNS)', 'var(--one)', ({ dns }) => dns],
  ['Connect (TCP)', 'var(--two)', ({ tcp }) => tcp],
  ['Encrypt (TLS)', 'var(--three)', ({ tls }) => tls],
  ['Answer', 'var(--four)', ({ firstByte, download }) => firstByte + download],
];

const worldRows = (id) => {
  const hours = entriesByTime(pages['24h'].world).map(([, hour]) => hour[id]).filter(Boolean);
  const codes = [...new Set(hours.flatMap(Object.keys))];
  return codes.map((code) => {
    const measured = hours.map((hour) => hour[code]).filter(Boolean);
    const answered = measured.filter(({ ok }) => ok);
    const times = phases.map(([, , pick]) => middle(answered.map(pick)) ?? 0);
    return {
      code, times, all: sum(times), median: middle(answered.map(({ p50 }) => p50)),
      slow: middle(answered.map(({ p95 }) => p95)),
      ok: sum(measured.map(({ ok }) => ok)), total: sum(measured.map(({ total }) => total)),
    };
  }).sort((a, b) => (a.median ?? Infinity) - (b.median ?? Infinity));
};

const stack = ({ times, all }, longest) => {
  const text = phases.map(([name], index) => `${name}: ${ms(times[index])}`).join('\n');
  const bar = element('div', { className: 'stack' }, ...phases.map(([, color], index) => {
    const part = element('i', { vars: { '--color': color } });
    part.style.flex = `0 1 ${(times[index] / longest) * 100}%`;
    return part;
  }));
  return all ? withTooltip(bar, text) : '';
};

const showWorld = () => {
  const rows = worldRows(find('#world-service').value);
  find('#world-service').hidden = !rows.length;
  if (!rows.length) {
    find('#world').textContent = 'No data yet';
    return;
  }
  const longest = Math.max(1, ...rows.map(({ all }) => all));
  find('#world').replaceChildren(
    legend(phases.map(([name, color]) => ({ name, color }))),
    table([['Country'], ['Where the time goes', 'wide'], ['Median', 'right'],
      ['Slowest 5 %', 'right'], ['Answered', 'right']],
    rows.map((row) => [country(row.code), stack(row, longest), ms(row.median), ms(row.slow),
      `${row.ok} of ${row.total}`])));
};

const tile = (value, text) =>
  element('div', {}, element('b', {}, value), text);

const shares = (title, counts, translate = String) => {
  const total = sum(Object.values(counts));
  if (!total) return '';
  const names = addUp(Object.entries(counts).map(([key, count]) => ({ [translate(key)]: count })));
  const { Other: other = 0, ...known } = names;
  const sorted = Object.entries(known).sort(([, a], [, b]) => b - a);
  const shown = sorted.slice(0, 7).filter(([, count]) => count / total >= 0.0005);
  const rest = other + sum(sorted.slice(shown.length).map(([, count]) => count));
  const rows = rest / total >= 0.0005 ? [...shown, ['Other', rest]] : shown;
  return element('div', {}, element('h3', {}, title),
    element('ul', { className: 'shares' }, ...rows.map(([key, count]) => withTooltip(
      element('li', { vars: { '--share': `${(count / total) * 100}%` } },
        element('span', {}, key), element('span', {}, percent(count / total))),
      `${number(count)} requests`))));
};

const cacheNames = {
  hit: 'From the cache', miss: 'From the server', bypass: 'Never cached', none: 'Answered by Cloudflare',
  dynamic: 'Never cached', expired: 'Renewed', revalidated: 'Still valid', stale: 'Old copy',
  updating: 'Old copy', other: 'Other',
};
const statusNames = {
  200: 'OK', 206: 'Part of a file', 301: 'Moved', 302: 'Moved', 304: 'Not changed', 308: 'Moved',
  400: 'Bad request', 403: 'Refused', 404: 'Not found',
  405: 'Method not allowed', 429: 'Too many requests',
  499: 'Visitor left', 500: 'Server error', 502: 'Bad gateway', 503: 'Try again later',
  520: 'Server error', 521: 'Server offline', 522: 'Server timeout',
};
const named = (names, withKey = false) => (key) => {
  if (!names[key]) return key === 'other' ? 'Other' : key;
  return withKey ? `${key} ${names[key]}` : names[key];
};

const statusShare = (counts, first) => sum(Object.entries(counts)
  .filter(([code]) => code.startsWith(first)).map(([, count]) => count));

const showTraffic = () => {
  const periods = entriesByTime(pages[range].traffic)
    .filter(([, data]) => data.requests);
  if (!periods.length) {
    find('#traffic').textContent = 'No data yet';
    return;
  }
  const total = (name) => addUp(periods.map(([, data]) => data[name]));
  const requests = sum(periods.map(([, data]) => data.requests));
  const [cache, codes] = [total('cache'), total('status')];
  const cached = sum(['hit', 'stale', 'updating', 'revalidated'].map((key) => cache[key] ?? 0));
  const times = periods.map(([time]) => time);
  const unit = range === '24h' ? 'hour' : 'day';

  find('#traffic').replaceChildren(
    element('div', { className: 'facts' },
      tile(compact(requests), 'requests'),
      tile(bytes(sum(periods.map(([, data]) => data.bytes))), 'sent'),
      tile(percent(cached / requests), 'from the cache'),
      tile(percent(statusShare(codes, '5') / requests, 2), 'server errors (5xx)'),
      tile(ms(middle(periods.map(([, data]) => data.origin_ms?.[0]))), 'response time')),
    element('div', {}, element('h3', {}, `Requests per ${unit}`), chart({
      times, label, format: compact, kind: 'columns',
      series: [{ name: 'Requests', values: periods.map(([, data]) => data.requests) }],
    })),
    element('div', { className: 'lists two' },
      element('div', {}, element('h3', {}, 'Server errors (5xx)'), chart({
        times, label, format: (value) => percent(value, 2),
        series: [{
          name: 'Share', color: 'var(--one)',
          values: periods.map(([, data]) => statusShare(data.status, '5') / data.requests),
        }],
      })),
      element('div', {}, element('h3', {}, 'Response time'),
        chart({
          times, label, format: ms,
          series: [
            { name: 'Median', color: 'var(--one)',
              values: periods.map(([, data]) => data.origin_ms?.[0]) },
            { name: 'Slowest 5 %', color: 'var(--two)',
              values: periods.map(([, data]) => data.origin_ms?.[1]) },
          ],
        }))),
    element('div', { className: 'lists' },
      shares('Answers', codes, named(statusNames, true)),
      shares('Cache', cache, named(cacheNames)),
      shares('Countries', total('country'), country),
      shares('Programs', total('browser'), named({ Unknown: 'Other' })),
      shares('Crawlers', total('bot'), named({ none: 'No known crawler' })),
      shares('Protocol', total('protocol'), named({}))));
};

const dataNames = {
  iplore: 'IP databases', atlas: 'Websites and networks', abuse: 'Abuse list',
  rdns: 'Reverse DNS', uaid: 'Crawlers and browsers', catalogue: 'Books',
  crawl: 'Facts from book websites',
};

const showData = () => {
  find('#data').replaceChildren(table([['Data'], ['Updated', 'right']],
    Object.entries(status.data).map(([key, time]) =>
      [dataNames[key] ?? key, `${duration(Math.max(0, now() - time))} ago`])));
};

const showIncidents = () => {
  const items = status.incidents.map(({ service, start, end, cause }) => element('li', {},
    element('small', {}, moment(start)), element('b', {}, `${nameOf(service)}: ${cause}`),
    element('small', {}, end ? duration(end - start) : 'Ongoing')));
  find('#incidents').replaceChildren(...items.length ? items : [element('li', {}, 'None')]);
};

const showCharts = () => {
  showResponse();
  showWorld();
  showTraffic();
};

const fillSelect = (select, services) => {
  select.replaceChildren(...services.map(({ id, name }) => element('option', { value: id }, name)));
};

const choose = async (button) => {
  pages[button.dataset.range] ??= await load(`api/page/${button.dataset.range}`);
  range = button.dataset.range;
  for (const other of document.querySelectorAll('[data-range]')) {
    other.ariaPressed = String(other === button);
  }
  showCharts();
};

const refresh = async () => {
  status = await load('api/status');
  showHeadline();
  showServices();
  showIncidents();
  showData();
};

const start = async () => {
  const [first, page] = await Promise.all([
    load('api/status'), load('api/page/24h').catch(() => ({}))]);
  status = first;
  pages['24h'] = page;

  fillSelect(find('#response-service'), status.services);
  const measured = new Set(Object.values(page.world ?? {}).flatMap(Object.keys));
  fillSelect(find('#world-service'), status.services.filter(({ id }) => measured.has(id)));
  showHeadline();
  showServices();
  showIncidents();
  showData();
  showCharts();
};

find('#response-service').addEventListener('change', showResponse);
find('#world-service').addEventListener('change', showWorld);
find('#test').addEventListener('click', ({ target }) => testConnection(status.services, target));
for (const button of document.querySelectorAll('[data-range]')) {
  button.addEventListener('click', () => choose(button));
}

start().catch(() => {
  find('#summary').textContent = 'The numbers could not be loaded. Please try again in a minute.';
});
setInterval(() => document.hidden || !status || refresh().catch(() => {}), 60_000);
