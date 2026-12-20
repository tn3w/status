const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];

const kinds = {
  day: 'uptime per day',
  hour: 'uptime per hour',
  minute: 'every check',
  world: 'tests from 8 countries per hour',
  probe: 'every test from 8 countries',
  'traffic-day': 'traffic per day',
  'traffic-hour': 'traffic per hour',
};

const toolsFor = (site) => [
  {
    name: 'get_status',
    description: `Whether ${site} works now: state, response time and uptime of every service, `
      + 'incidents and the age of the data',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Status now', readOnlyHint: true },
  },
  {
    name: 'get_history',
    description: `Past uptime, response times and traffic of ${site}. Keys are Unix seconds. `
      + 'day and hour: [good checks, all checks, median, 95th, 99th percentile in ms] by service. '
      + 'world: [answered, all tests, median, 95th percentile in ms, without DNS] '
      + 'by service and country',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string', enum: Object.keys(kinds),
          description: Object.entries(kinds).map((entry) => entry.join(': ')).join('; '),
        },
        range: {
          type: 'string',
          description: 'latest, a day in UTC like 2026-12-31, or the last days like 7d. '
            + 'minute allows only 1d, probe up to 7d',
        },
      },
      required: ['kind', 'range'],
      additionalProperties: false,
    },
    annotations: { title: 'History', readOnlyHint: true },
  },
];

const pathOf = ({ name, arguments: input = {} }) => {
  if (name === 'get_status') return 'status';
  if (name !== 'get_history' || !Object.hasOwn(kinds, input.kind)) return null;
  return `${input.kind}/${input.range}`;
};

const callTool = async (params, askApi) => {
  const path = pathOf(params);
  if (!path) return { error: { code: -32602, message: 'Unknown tool or kind' } };
  const response = await askApi(path);
  const content = [{ type: 'text', text: await response.text() }];
  return { result: { content, isError: !response.ok } };
};

const initialize = (site, { protocolVersion } = {}) => ({
  protocolVersion: versions.includes(protocolVersion) ? protocolVersion : versions[0],
  capabilities: { tools: {} },
  serverInfo: { name: `status.${site}`, version: '1.0.0' },
  instructions: `Uptime, response times and traffic of ${site}. Start with get_status.`,
});

const answer = async ({ method, params = {} }, site, askApi) => {
  if (method === 'initialize') return { result: initialize(site, params) };
  if (method === 'ping') return { result: {} };
  if (method === 'tools/list') return { result: { tools: toolsFor(site) } };
  if (method === 'tools/call') return callTool(params, askApi);
  return { error: { code: -32601, message: 'Method not found' } };
};

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Protocol-Version',
  'Cache-Control': 'no-store',
};

export const answerMcp = async (request, site, askApi) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST, OPTIONS' } });
  }

  const message = await request.json().catch(() => null);
  if (typeof message?.method !== 'string') {
    const error = { code: -32600, message: 'Send one JSON-RPC request' };
    return Response.json({ jsonrpc: '2.0', id: null, error }, { status: 400, headers });
  }
  if (message.id === undefined) return new Response(null, { status: 202, headers });

  const { id } = message;
  return Response.json({ jsonrpc: '2.0', id, ...await answer(message, site, askApi) }, { headers });
};
