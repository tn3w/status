import { hosts } from './services.js';

const smallest = 10;
const answeredByServer = ['miss', 'expired', 'revalidated', 'bypass', 'dynamic'];

const dimensions = {
  status: 'edgeResponseStatus',
  cache: 'cacheStatus',
  country: 'clientCountryName',
  protocol: 'clientRequestHTTPProtocol',
  browser: 'userAgentBrowser',
  bot: 'verifiedBotCategory',
};

const breakdown = ([name, dimension]) => `${name}: httpRequestsAdaptiveGroups(
  limit: 300, orderBy: [count_DESC], filter: $filter) {
    count sum { edgeResponseBytes } dimensions { key: ${dimension} }
  }`;

const query = `query ($zones: [string!], $filter: ZoneHttpRequestsAdaptiveGroupsFilter_InputObject,
  $origin: ZoneHttpRequestsAdaptiveGroupsFilter_InputObject) {
  viewer { zones(filter: { zoneTag_in: $zones }) {
    zoneTag
    all: httpRequestsAdaptiveGroups(limit: 1, filter: $filter) {
      count avg { sampleInterval } sum { edgeResponseBytes }
    }
    origin: httpRequestsAdaptiveGroups(limit: 1, filter: $origin) {
      quantiles { originResponseDurationMsP50 originResponseDurationMsP95
        originResponseDurationMsP99 }
    }
    ${Object.entries(dimensions).map(breakdown).join('\n')}
  } }
}`;

const requests = ({ count }) => count;
const sentBytes = ({ sum }) => sum.edgeResponseBytes;

export const foldSmall = (groups, name, amount = requests) => {
  const totals = {};
  for (const group of groups) {
    const hidden = name !== 'status' && group.count < smallest;
    const label = hidden ? 'other' : String(group.dimensions.key || 'none');
    totals[label] = (totals[label] ?? 0) + amount(group);
  }
  return totals;
};

export const toSite = (zone) => {
  const [all] = zone.all;
  if (!all) return { requests: 0 };
  const quantiles = zone.origin[0]?.quantiles ?? {};
  return {
    requests: all.count,
    bytes: all.sum.edgeResponseBytes,
    sample_interval: Math.round(all.avg.sampleInterval * 10) / 10,
    origin_ms: [50, 95, 99].map((share) =>
      quantiles[`originResponseDurationMsP${share}`] ?? null),
    ...Object.fromEntries(
      Object.keys(dimensions).map((name) => [name, foldSmall(zone[name], name)])),
    cache_bytes: foldSmall(zone.cache, 'cache', sentBytes),
  };
};

const iso = (time) => new Date(time * 1000).toISOString();

export const fetchTraffic = async (env, start, length) => {
  const zones = { [env.ZONE_TN3W]: 'tn3w.dev', [env.ZONE_SHLF]: 'shlf.bid' };
  const filter = {
    datetime_geq: iso(start), datetime_lt: iso(start + length),
    clientRequestHTTPHost_in: hosts, requestSource: 'eyeball',
  };
  const origin = { ...filter, cacheStatus_in: answeredByServer };
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.ANALYTICS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { zones: Object.keys(zones), filter, origin } }),
  });
  const { data, errors } = await response.json();
  if (errors?.length) throw new Error(`Analytics: ${errors[0].message}`);
  return Object.fromEntries(data.viewer.zones.map((zone) => [zones[zone.zoneTag], toSite(zone)]));
};
