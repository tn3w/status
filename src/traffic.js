import { hosts } from './services.js';

const smallest = 10;

const dimensions = {
  status: 'edgeResponseStatus',
  cache: 'cacheStatus',
  country: 'clientCountryName',
  protocol: 'clientRequestHTTPProtocol',
  browser: 'userAgentBrowser',
  bot: 'verifiedBotCategory',
};

const breakdown = ([name, dimension]) => `${name}: httpRequestsAdaptiveGroups(
  limit: 300, orderBy: [count_DESC], filter: $filter) { count dimensions { key: ${dimension} } }`;

const query = `query ($zones: [string!], $filter: ZoneHttpRequestsAdaptiveGroupsFilter_InputObject) {
  viewer { zones(filter: { zoneTag_in: $zones }) {
    zoneTag
    all: httpRequestsAdaptiveGroups(limit: 1, filter: $filter) {
      count avg { sampleInterval } sum { edgeResponseBytes }
      quantiles { originResponseDurationMsP50 originResponseDurationMsP95
        originResponseDurationMsP99 }
    }
    ${Object.entries(dimensions).map(breakdown).join('\n')}
  } }
}`;

export const foldSmall = (groups, name) => {
  const counts = {};
  for (const { count, dimensions: { key } } of groups) {
    const hidden = name !== 'status' && count < smallest;
    const label = hidden ? 'other' : String(key || 'none');
    counts[label] = (counts[label] ?? 0) + count;
  }
  return counts;
};

const toSite = (zone) => {
  const [all] = zone.all;
  if (!all) return { requests: 0 };
  const { quantiles } = all;
  return {
    requests: all.count,
    bytes: all.sum.edgeResponseBytes,
    sample_interval: Math.round(all.avg.sampleInterval * 10) / 10,
    origin_ms: [quantiles.originResponseDurationMsP50, quantiles.originResponseDurationMsP95,
      quantiles.originResponseDurationMsP99],
    ...Object.fromEntries(
      Object.keys(dimensions).map((name) => [name, foldSmall(zone[name], name)])),
  };
};

const iso = (time) => new Date(time * 1000).toISOString();

export const fetchTraffic = async (env, start, length) => {
  const zones = { [env.ZONE_TN3W]: 'tn3w.dev', [env.ZONE_SHLF]: 'shlf.bid' };
  const filter = {
    datetime_geq: iso(start), datetime_lt: iso(start + length),
    clientRequestHTTPHost_in: hosts, requestSource: 'eyeball',
  };
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.ANALYTICS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { zones: Object.keys(zones), filter } }),
  });
  const { data, errors } = await response.json();
  if (errors?.length) throw new Error(`Analytics: ${errors[0].message}`);
  return Object.fromEntries(data.viewer.zones.map((zone) => [zones[zone.zoneTag], toSite(zone)]));
};
