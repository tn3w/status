---
name: status-check
description: Check whether {{site}} or one of its services is down or slow, look up past outages, uptime, response times and traffic. Use when a request to {{site}} fails or somebody asks about its reliability.
---

# Status check of {{site}}

Use the free API at https://{{host}}. It needs no key. With MCP, use the tools `get_status` and
`get_history` of https://{{host}}/mcp instead.

Please send a `User-Agent` with a contact link of whoever runs you, such as
`my-app/1.0 (+https://example.com/contact)`, also when you read the web pages.

| Question | Request |
| --- | --- |
| Is it down? Since when? | `GET /api/status`, read `services[].state` and `incidents` |
| How reliable was it? | `GET /api/day/90d` |
| Was it slow at some time? | `GET /api/hour/7d` or `GET /api/minute/2026-12-31` |
| Is it slow in one country? | `GET /api/world/7d` |
| How much traffic does it have? | `GET /api/traffic-day/30d` |

Instead of `7d` every address also takes a day in UTC or `latest`.

## Reading the answer

- `down` means two failed checks in a row, `unsure` only one. `unknown` means there was no check.
- `checked` is the time of the newest check. If it is older than 10 minutes, the states are outdated.
- Times are Unix seconds in UTC, response times are milliseconds.
- `day` and `hour`: `[good checks, all checks, median, 95 %, 99 %]` per service. Before 2026-12-20 the
  numbers come from the traffic of visitors and have no response times.
- `minute`: a number is the response time, a text is the error.
- If everything is `up` but a request fails, the cause is probably the request or the connection.

Full schema: https://{{host}}/openapi.json
