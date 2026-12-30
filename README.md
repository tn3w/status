# status

The status pages [status.tn3w.dev](https://status.tn3w.dev/) and
[status.shlf.bid](https://status.shlf.bid/), one Cloudflare Worker with a D1 database.

- Every minute it sends a real request to each service and reads the answer.
- Every 10 minutes [Globalping](https://globalping.io/) opens the sites from 8 countries.
- Traffic totals come from Cloudflare's analytics. Countries and programs with
  fewer than 10 requests are “other”, and the running hour is not published.

## API

The API needs no key: [tn3w.dev](https://status.tn3w.dev/docs), [shlf.bid](https://status.shlf.bid/docs).
`openapi.json` ([tn3w.dev](https://status.tn3w.dev/openapi.json),
[shlf.bid](https://status.shlf.bid/openapi.json)) describes every request and field in the
OpenAPI 3.1 format, to generate a client or give to an AI assistant.

Every day is kept in the branch [`data`](https://github.com/tn3w/status/tree/data). Copies for when Cloudflare is down:
[tn3w.dev](https://tn3w.github.io/status/tn3w.dev/), [shlf.bid](https://tn3w.github.io/status/shlf.bid/).

## Run

```sh
npm install
npm test
npx wrangler d1 execute status --remote --file schema.sql
npx wrangler deploy
```

Secrets: `GLOBALPING_TOKEN`, `ANALYTICS_TOKEN`, `HEARTBEAT_TOKEN`, `ZONE_TN3W`, `ZONE_SHLF`.
