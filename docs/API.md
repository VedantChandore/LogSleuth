# HTTP reference

Use JSON and keep cookies between requests. All routes use the /api prefix. The [README](../README.md#http-api) lists investigation CRUD, events and feedback. The following routes extend that contract.

| Method and path | Contract |
|---|---|
| POST /auth/register or /auth/login | Send name (3–40 letters, digits, dots, underscores or hyphens) and password (10–128 characters). Returns name and sets a 24-hour cookie. |
| POST /auth/logout | Revokes the active account session and clears cookies. |
| GET /config | Returns provider availability and the signed-in name if present. |
| GET /investigations/:id/baseline | Service, window count, median and current 5xx percentages, and review flag. Empty when support is insufficient. |
| GET /investigations/:id/memory | Current review plus at most three similar resolved incidents. |
| PUT /investigations/:id/memory | Save the complete review below. States are Investigating, Mitigated and Resolved. Severities are P0 through P3. |
| GET /memory | Latest 100 saved reviews in this account or guest session. |
| DELETE /memory/:id | Forget the review using the original investigation ID. |
| POST /deployment-check | Compare before and after text without storing either or invoking an AI provider. Returns metrics and pass, review or insufficient. |

```json
{"severity":"P1","state":"Resolved","assignee":"On-call","notes":"Verified recovery","cause":"Pool exhausted","solution":"Released idle clients"}
```

## CI example

Use synthetic or sanitized input. The example fails closed if evidence is insufficient. Requires curl and jq.

```sh
set -eo pipefail
jq -n --rawfile before before.log --rawfile after after.log '{before:$before,after:$after}' |
  curl -fsS http://127.0.0.1:4173/api/deployment-check -H 'Content-Type: application/json' --data-binary @- |
  jq -e '.verdict == "pass"'
```

Invalid input returns 400, rejected credentials 401, missing or inaccessible cases 404, duplicate usernames 409, oversized uploads 413 and throttled requests 429. A 202 creation response only acknowledges the job. Read status and error from the investigation or SSE. A reset event means the worker reclaimed the investigation and clients should discard previous steps.
