const date = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ');
const percent = (value) => (value === null ? 'unknown' : `${value}%`);

const row = ({ name, url, state, problem, response_ms: time, uptime_24h, uptime_90d }) => {
  const cells = [
    `[${name}](${url})`, problem ? `${state}, ${problem}` : state,
    time === null ? '' : `${time} ms`, percent(uptime_24h), percent(uptime_90d),
  ];
  return `| ${cells.join(' | ')} |`;
};

const incident = ({ service, start, end, cause }) =>
  `- ${service}: ${date(start)} to ${end ? date(end) : 'now'}, ${cause}`;

export const wantsMarkdown = (request) =>
  request.headers.get('Accept')?.includes('text/markdown') ?? false;

export const statusPage = ({ site, checked, services, incidents }, host) => `# Status of ${site}

Checked every minute, last ${checked ? `at ${date(checked)} UTC` : 'never'}.

| Service | State | Answered in | Uptime 24 hours | Uptime 90 days |
|---|---|---|---|---|
${services.map(row).join('\n')}

## Incidents

${incidents.slice(0, 20).map(incident).join('\n') || 'None.'}

## More

- [Same as JSON](https://${host}/api/status)
- [All requests, the MCP server and data of every day](https://${host}/llms.txt)
`;
