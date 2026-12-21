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
  <a href="https://drive.google.com/file/d/1jB5dPQTn2nM5j188EBSMmx6Lq6BhRQyf/view?usp=sharing"><b>Watch the narrated demo · 5:11</b></a> &nbsp; · &nbsp;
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

# 🤖 Code0: My Development Assistant

![Code0](https://img.shields.io/badge/AI%20assistant-Code0-6f42c1?style=for-the-badge&logo=visualstudiocode&logoColor=white)
![Workflow](https://img.shields.io/badge/workflow-draft%20with%20AI%2C%20verify%20by%20hand-2ea44f?style=for-the-badge)

> **LogSleuth** was built with [Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0) inside VS Code, used as a **pair programmer, not an autopilot**. Code0 sped up the parts that are tedious or easy to get subtly wrong. The architecture, the agent loop and the evidence-grounding logic are my own design, and I can explain every line of them.

## ⚡ At a Glance

| # | Task | Code0's role | What I did myself |
|---|------|--------------|-------------------|
| 1 | Statistical anomaly engine (MAD, P95, baselines) | Drafted the math and edge-case tests | Hand-checked results, handled flat-series edge cases |
| 2 | Log template mining and incident similarity | Drafted the normalization pipeline and Jaccard matching | Tuned the patterns against real log samples |
| 3 | Agent safety layer (Zod, redaction, budgets) | Drafted schemas, regex patterns and test cases | Reviewed every schema and attacked the redactor with fake secrets |
| 4 | Durable background investigation jobs | Suggested the claim/lease pattern and recovery scan | Crash-tested it by killing the server mid-run |
| 5 | Live updates over Server-Sent Events | Drafted the SSE endpoint and the React hook | Tested dropped connections and closed tabs |

## 🧭 How I Worked With Code0

1. **Ask a specific question.** I described the exact behavior and edge cases, never "build the feature".
2. **Read before accepting.** I did not keep any code I could not explain.
3. **Verify independently.** Every algorithm was tested on logs with known answers: three sample incidents (a bad deploy, an OOM kill and a Mongo pool exhaustion) with ground truth for the root cause and the evidence lines.
4. **Keep the final decisions human.** Design choices and trade-offs are mine.

---

## 1️⃣ Statistical Anomaly Detection (MAD, P95, Baselines)

- **What I asked:** Robust anomaly detection for per-minute error counts and latency that is not thrown off by the spikes it is trying to find, plus P95 latency and a baseline-vs-incident comparison for deployment regressions.
- **How Code0 helped:** Drafted the median/MAD/modified z-score functions and the percentile calculation, and suggested edge cases to test (empty input, single value, flat series).
- **What I verified:** Recomputed small datasets by hand and checked the percentile method. I handled the `MAD = 0` case (a flat series), which would otherwise divide by zero, and set the thresholds myself.
- **Outcome:** Error and latency spikes in the sample incidents are flagged accurately with few false alarms, and post-deploy P95 regressions against the baseline are detected.

## 2️⃣ Log Template Mining and Incident Similarity

- **What I asked:** Collapse thousands of lines into a few error fingerprints by normalizing variable parts (numbers, UUIDs, IPs, durations, request IDs), then compare incidents by the templates they share.
- **How Code0 helped:** Drafted the normalization pipeline, the hash-based fingerprints and the Jaccard similarity over template sets.
- **What I verified:** Ran it on all three sample logs and inspected the groups by eye. I loosened replacements that were merging distinct errors, and tested Jaccard on identical, disjoint and empty sets.
- **Outcome:** A log of over 1,000 lines reduces to a handful of templates, and past incidents with similar fingerprints surface as historical knowledge.

## 3️⃣ Agent Safety Layer: Validation, Redaction and Budgets

- **What I asked:** Strict schemas for the five analysis tools and the final report, rejection of malformed LLM output, and masking of secrets before any log text leaves the server.
- **How Code0 helped:** Drafted the Zod schemas, the redaction patterns (JWTs, bearer tokens, API keys, emails, IPs, database URIs) and the unit-test cases.
- **What I verified:** Read every schema against the tool it guards. I fed the redactor logs full of fake secrets and checked it did not over-redact normal content such as timestamps and IDs, and I used a mock provider that never stops to confirm the step and token limits.
- **Outcome:** Bad tool arguments return a structured error to the agent instead of crashing it, runaway loops stop at the budget, and no raw secrets reach Groq or Gemini.

## 4️⃣ Durable Background Investigations

- **What I asked:** Investigations that survive server restarts, never run twice, and respect a concurrency limit.
- **How Code0 helped:** Suggested an atomic claim using `findOneAndUpdate` with a lease/heartbeat timestamp, a startup recovery scan for stale jobs, and a worker concurrency cap.
- **What I verified:** Killed the server mid-investigation and confirmed the job was resumed or marked failed. I started two workers to confirm no job was processed twice, and checked the indexes and automatic expiration.
- **Outcome:** Jobs are crash-safe and visible in the UI with accurate status.

## 5️⃣ Real-Time Updates With Server-Sent Events

- **What I asked:** Stream each agent step (thought, tool call, result) to the browser live, and recover cleanly from dropped connections.
- **How Code0 helped:** Drafted the Express SSE endpoint (headers, heartbeat, cleanup on close) and a React hook with automatic reconnect.
- **What I verified:** Closed tabs and dropped the network mid-investigation, confirming no leaked listeners and no duplicated events after reconnecting.
- **Outcome:** The investigation trace updates live and survives flaky connections.

---

## 🪞 Reflection

Code0 was most useful for well-defined, testable units of work: statistics, regex-heavy pipelines, schemas and boilerplate. Its suggestions were sometimes plausible but incomplete on edge cases such as empty input, flat series and unusual log formats. That is why every algorithm in this project has tests and runs against logs with known answers, and why I treated the AI as a fast first draft, never as the final authority.
## Limits and data retention

- Uploads are limited to 5 MiB, 50,000 lines and 8,192 characters per line. Mixed clocks, missing timestamps and reused trace IDs can mislead correlation.
- The verifier checks retrieved excerpts up to 320 characters long. Rule-based diagnoses can miss unfamiliar failures, and AI-generated conclusions can be incorrect.
- Sign in before importing to retain confirmed resolutions. Guest history stays separate. MongoDB schedules investigation deletion after 24 hours. Account reviews and normalized signatures remain until removed from the incident library.
- The default deployment binds to loopback. Before exposing it to other users, configure HTTPS, registration policies, usage quotas and appropriate controls for sensitive logs.
