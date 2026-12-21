<p align="center">
  <img src="docs/banner.svg" alt="LogSleuth — Trace a failure back to the log line" width="100%">
</p>

<p align="center">
  <a href="https://github.com/VedantChandore/LogSleuth/actions/workflows/checks.yml"><img alt="Build and tests" src="https://github.com/VedantChandore/LogSleuth/actions/workflows/checks.yml/badge.svg"></a>
  <img alt="Node.js 24 or newer" src="https://img.shields.io/badge/Node.js-24%2B-166c55">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&amp;logoColor=white">
  <img alt="No AI key required" src="https://img.shields.io/badge/Local_mode-No_API_key-087763">
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/VedantChandore/LogSleuth/main/docs/LogSleuth-demo.mp4"><b>Watch the narrated demo · 5:11</b></a> &nbsp; · &nbsp;
  <a href="docs/VIDEO.md">Chapters and transcript</a> &nbsp; · &nbsp;
  <a href="public/walkthrough.webm">16-second preview</a>
</p>

**LogSleuth** helps developers investigate failures across application and server logs. Upload a set of logs, follow a request across services, and check the evidence behind each finding. Save a confirmed fix and retrieve it when the same error patterns recur.

The checkout example above follows request `r42`. The database reports an exhausted connection pool four seconds before the gateway returns a 502. LogSleuth lets you inspect that sequence, compare it with earlier traffic, and decide what to check next.

[Quick start](#quick-start) · [Features](#features) · [Architecture](#architecture) · [Tests](#tests) · [AI development experience](#ai-development-experience)

![The investigation report beside the original log, with the cited connection refusal highlighted](docs/report.png)

## Quick start

Clone the repository, then choose **Docker Compose** or **Node.js**. Both options support local analysis without credentials.

```sh
git clone https://github.com/VedantChandore/LogSleuth.git
cd LogSleuth
```

### Docker Compose

Install Docker with the Compose plugin and start the Docker engine. The following command builds the app and starts MongoDB 7 with a persistent volume.

```sh
docker compose up --build -d
```

Open **[LogSleuth on port 4180](http://127.0.0.1:4180)**. Run `docker compose down` to stop the services and retain the database.

### Node.js and MongoDB

Install Node.js 24 or newer and npm. Start MongoDB locally or use a MongoDB connection string.

```sh
npm ci
cp .env.example .env
```

The default database is `mongodb://127.0.0.1:27017/logsleuth`. For a different server, set `MONGODB_URI` in `.env` before starting.

```sh
npm run build
npm start
```

Open **[LogSleuth on port 4173](http://127.0.0.1:4173)**. Run `npm run dev` to rebuild and restart after edits.

> [!TIP]
> For a first visit, select **Take the tour**. It opens a synthetic checkout incident in local mode and walks through the evidence, replay controls and resolution form.

## Try an investigation

1. Select **Local · no AI** and run **Nginx 502 spike**.
2. Click **L6** in the report. The proxy attempted to reach port `8080`. Line 4 says the payment service started on `8081`. Check the proxy configuration against the deployed service.
3. Open **Tool trace** to inspect the searches and returned excerpts. Under **Compare incidents & trace requests**, search for `pay-a9` to isolate the affected traffic.
4. Once you verify a fix, record it under **Incident resolution** and save as **Resolved**. Run the example again to see the earlier fix and its signature overlap.

<details>
<summary><b>Practice lab · 4,393 synthetic log lines across three cases</b></summary>

Select **Try sample logs** to run a case or download its file. Open the **Practice answer key** after investigating to compare the diagnosis with the expected cause, supporting lines and unrelated warnings. The analyzer does not read the answer key.

| Sample | Lines | Question |
| --- | ---: | --- |
| [Deployment failure](public/practice/01-deploy-502-missing-env.txt) | 1,082 | Why did the proxy return 502s after a release? |
| [Worker restarts](public/practice/02-oom-kill-unbounded-cache.txt) | 1,874 | Why does a report worker restart every half hour? |
| [Database timeouts](public/practice/03-mongo-pool-exhaustion.txt) | 1,437 | Why did requests start queuing after 09:15? |

![Workspace with upload controls and example investigations](docs/workspace.png)

</details>

## Features

| Task | How LogSleuth helps |
| --- | --- |
| **Combine logs** | Paste text or upload up to ten files. Merge time-stamped events while retaining source file and line references. |
| **Trace a failure** | Follow request, trace or correlation IDs across services. Replay events at 1×, 2× or 5× and jump to the source. |
| **Find unusual activity** | Group recurring log templates, inspect error histograms and flag spikes against a rolling median and median absolute deviation. |
| **Compare releases** | Compare HTTP 5xx rates, P95 latency and error patterns. Use the [deployment-check API](docs/API.md#ci-example) to evaluate a release in CI. |
| **Check the diagnosis** | Inspect tool arguments and results. The verifier flags quotes missing from retrieved excerpts and lowers confidence. |
| **Resolve incidents** | Set severity and assignee, add notes, record a confirmed cause and fix, or reopen an incident. The library reports mean resolution time. |
| **Reuse previous fixes** | Rank prior resolutions by overlap between normalized error signatures. Review the evidence before applying a suggested fix. |
| **Share findings** | Rate reports and export Markdown with cited events, service trails and the saved human review. |

### Analysis modes

| Mode | Configuration | Behavior |
| --- | --- | --- |
| **Local** | None | Runs deterministic tools and rules. Correlation, replay, comparison and incident memory work without external AI. |
| **Groq** | `GROQ_API_KEY`, optional `GROQ_MODEL` | Starts with local searches. The model can request follow-up context before returning a structured report. |
| **Gemini** | `GEMINI_API_KEY` and `GEMINI_MODEL` | Uses a function-calling model to select tools within a step and token budget. |

Configure providers in the server’s [environment file](.env.example). Restart the Node process or run `docker compose up -d` after changing settings. Select a provider in the workspace. Provider charges and quotas may apply.

> [!IMPORTANT]
> The server receives uploaded content. Masking covers common credentials, email addresses and IP formats, but can miss sensitive data. Remove confidential details before uploading. Live modes send masked excerpts and metadata to the selected provider. A matched quote confirms the text exists. It cannot prove causation.

## Architecture

```mermaid
flowchart LR
  A[React workspace] --> B[Express API]
  B --> C[(MongoDB)]
  C --> D[Worker lease]
  D --> E[Local log tools]
  E <--> F[Rules or AI provider]
  F --> G[Evidence verifier]
  G --> C
  C --> H[Server-sent events]
  H --> A
```

| Layer | Technologies | Implementation |
| --- | --- | --- |
| Workspace | React 19, TypeScript, Vite, Lucide | [Investigation UI](client/main.tsx) · [Replay and resolution](client/Operations.tsx) |
| Analysis | TypeScript, RE2JS, Zod | [Statistics and correlation](shared/intelligence.ts) · [Tools](server/tools.ts) · [Verifier](server/verify.ts) |
| API and identity | Node.js 24, Express 5, scrypt, HTTP-only cookies | [Routes](server/app.ts) · [Accounts](server/accounts.ts) |
| Storage and recovery | MongoDB, Mongoose, TTL and unique indexes | [Leased workers](server/jobs.ts) · [Resolution memory](server/memory.ts) |
| Optional AI | Groq HTTP API, Google Gen AI SDK | [Groq adapter](server/groq.ts) · [Agent loop](server/agent.ts) |
| Delivery | Node test runner, Supertest, Playwright, Docker Compose, GitHub Actions | [Tests](tests) · [CI workflow](.github/workflows/checks.yml) |

Workers claim jobs with an atomic MongoDB update and renew their lease while investigating. After a crash, another worker can reclaim an expired lease. The UI receives saved steps through Server-Sent Events.

[Architecture and algorithms](docs/ARCHITECTURE.md) · [API reference](docs/API.md) · [Docker configuration](compose.yaml)

## HTTP API

<details>
<summary><b>Investigation endpoints and request format</b></summary>

Keep the session cookie between requests. All paths below use the `/api` prefix.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/config` | Check provider availability and account identity |
| POST | `/investigations` | Submit `{"title":"example","mode":"demo","log":"ERROR pool exhausted"}` and receive a job ID |
| GET | `/investigations` | List recent investigations |
| GET | `/investigations/:id` | Read masked logs, steps, status and findings |
| GET | `/investigations/:id/events` | Replay and stream tool results |
| PATCH | `/investigations/:id` | Save feedback of `1` or `-1` |
| DELETE | `/investigations/:id` | Delete an investigation |

The API calls local mode `demo`. A 202 response acknowledges job creation. Inspect the stream or the stored status for completion.

</details>

## Tests

Run `npm ci` first. The full suite requires MongoDB. Set `TEST_MONGODB_URI` in your shell to override the default local test database.

```sh
npm run build
npm test
```

The **23 automated tests** cover tool boundaries, redaction, fabricated citations, provider responses, incident matching, account isolation, lease recovery, deployment checks and all three practice cases. GitHub Actions runs the build and tests against MongoDB 7.

<details>
<summary><b>Browser and isolated checks</b></summary>

| Command | Coverage |
| --- | --- |
| `node --test tests/core.test.ts` | Core tools and provider simulations without a database |
| `npm run test:browser` | Desktop and mobile layouts, uploads, evidence navigation, feedback and export. Refreshes the README screenshots. |
| `node tests/walkthrough.mjs` | Checkout replay, multi-file merging and saved resolution recall |
| `node tests/guide.mjs` | Guided tour, practice downloads and answer-key navigation |

Browser checks require Chrome and a running app on port 4173. The guide and walkthrough also accept `APP_URL`. Running every browser suite in quick succession can trigger the 12-investigations-per-minute limit.

The recorded demo includes a live Groq run. Gemini verification used simulated SDK responses.

</details>

## AI development experience

**Code0 2.3.5** contributed source navigation through the local indexer bundled with its VS Code extension. Two indexing runs covered the following areas. The catalog supplied symbol and route locations. Separate tests checked behavior.

| Development task | What Code0 surfaced | Independent check and outcome |
| --- | --- | --- |
| Locate masking and query logic | The [first indexed revision](https://github.com/VedantChandore/LogSleuth/commit/69b6dff) identified `redact` and `runTool` in [tools.ts](server/tools.ts). | [Core tests](tests/core.test.ts) checked masking, line preservation, one-based ranges and malformed search inputs. |
| Trace report verification | The same catalog located `verify` and its nested `check` function in [verify.ts](server/verify.ts). | Tests supplied an unseen line, fabricated quote and out-of-range reference. Only the valid citation counted, and confidence fell to low. |
| Review the investigation API | The [second indexed revision](https://github.com/VedantChandore/LogSleuth/commit/c3636c4) exposed seven Express routes, including the event stream. | The route list was compared with the API source. [Supertest](tests/api.test.ts) exercised creation, streaming, retrieval, feedback, deletion and session isolation against MongoDB. |

Codex wrote the application and tests. Code0’s role was indexing and source navigation. Groq and Gemini are optional runtime providers.

## Limits and data retention

- Uploads are limited to 5 MiB, 50,000 lines and 8,192 characters per line. Mixed clocks, missing timestamps and reused trace IDs can mislead correlation.
- The verifier checks retrieved excerpts up to 320 characters long. Rule-based diagnoses can miss unfamiliar failures, and AI-generated conclusions can be incorrect.
- Sign in before importing to retain confirmed resolutions. Guest history stays separate. MongoDB schedules investigation deletion after 24 hours. Account reviews and normalized signatures remain until removed from the incident library.
- The default deployment binds to loopback. Before exposing it to other users, configure HTTPS, registration policies, usage quotas and appropriate controls for sensitive logs.
