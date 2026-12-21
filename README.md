# LogSleuth

Investigate an application log, inspect the tool calls behind a diagnosis, and jump from a claim to the exact line that supports it. Built with MongoDB, Express, React, Node.js and TypeScript.

**[Full narrated demonstration · 5:11](https://github.com/VedantChandore/LogSleuth/raw/refs/heads/main/docs/LogSleuth-demo.mp4)** · [Chapter index and transcript](docs/VIDEO.md)

Follow a checkout failure from the first database error through request tracing, incident replay and resolution. The second half compares releases, checks a practice case and revisits the same outage with Groq. The MP4 includes English narration, on-screen captions and chapter markers.

![LogSleuth report with the upstream connection failure highlighted](docs/report.png)

[Watch the checkout investigation](public/walkthrough.webm) · [Architecture](docs/ARCHITECTURE.md) · [API and CI example](docs/API.md)

### First visit

Select **Take the tour** to explore the upload area, provider choices, sample library, diagnosis, replay and saved resolutions. The tour opens a short synthetic checkout incident in local mode. Use **Back**, **Skip tour** or Escape to navigate or leave.

**Try sample logs** opens three longer practice cases. Run them directly or download the synthetic files. After investigating, expand **Practice answer key** for the expected cause, suggested fix and clickable evidence. Unrelated events are marked separately. The answer keys are independent of the diagnostic engine.

| Practice case | Lines | What to investigate |
| --- | ---: | --- |
| Deployment failure | 1,082 | Why a release led to gateway errors |
| Worker restarts | 1,874 | Why the report worker repeatedly exits |
| Database timeouts | 1,437 | Why requests start queuing after 09:15 |

Run `node tests/guide.mjs` with the app running and Chrome installed to check both desktop and mobile tours, downloads and evidence navigation.

### Investigate without an AI key

Choose **Replay a multi-service checkout outage** in **Local · no AI** mode. Expand **Incident replay**, follow request r42 across the gateway, database and payments service, then compare the database spike with the previous five active minutes. Open **Incident resolution**, enter the verified cause and fix, and save as Resolved. Run the sample again to retrieve the previous fix. Reopen an incident by changing its state to Investigating.

Upload up to ten logs together to merge events in time order. Each merged line retains its file and original line number. Compare a saved baseline to see HTTP failure rates and P95 latency. **Export report** includes the operational evidence and the saved human review.

Sign in before importing to retain the resolution library across browser sessions. Guest history stays separate. Raw investigation records expire after 24 hours. Saved account reviews and signatures remain until removed from **History → Incident library**.

### A 30-second walkthrough

1. Start the app and choose **Nginx 502 spike** in local mode. No AI key is needed.
2. Click **L6**. The proxy tried port 8080. Compare that with line 4, where the new service announces port 8081. This suggests a configuration mismatch. Check the active proxy configuration before changing it.
3. Open **Tool trace** to inspect the arguments and returned rows. Switch back to **Report** to download Markdown.
4. Try the container or MongoDB sample. Then paste a single `INFO ready` line to see how the app handles insufficient evidence.

![Paste, upload or select a sample](docs/workspace.png)

## Docker Compose

Run `docker compose up --build -d` from the repository root and open [localhost:4180](http://127.0.0.1:4180). This starts MongoDB with a persistent volume and serves the app on loopback. No key is required. Use `docker compose down` to stop both services while retaining the volume.

## Run locally

Use Node 24 or newer, npm, and a running MongoDB server. The app binds to the loopback interface by default. From a fresh checkout:

```sh
git clone https://github.com/VedantChandore/LogSleuth.git
cd LogSleuth
npm ci
cp .env.example .env
npm run build
npm start
```

Open [localhost:4173](http://127.0.0.1:4173). If MongoDB is not running locally on port 27017, set `MONGODB_URI` in `.env` before starting. For a disposable database with Docker, run `docker run --rm -d --name logsleuth-db -p 127.0.0.1:27017:27017 mongo:7`. Run `npm run dev` to rebuild and start after changes.

**Local** uses deterministic rules for upstream refusals, container OOM events and pool exhaustion. The rules inspect tool results and can miss variants. **Gemini** lets a model choose follow-up queries based on results. Set both `GEMINI_API_KEY` and `GEMINI_MODEL` to a server-side key and an available Gemini model supporting function calling. Restart and select Gemini in the dropdown. Provider quotas and charges may apply. No key belongs in the React build.

## From log to report

| Module | Responsibility |
| --- | --- |
| [Client](client/main.tsx) | Reads UTF-8 files locally, sends text, streams progress and displays searchable evidence, feedback and session history |
| [API](server/app.ts) | Validates input, masks sensitive fields, stores investigations and streams persisted steps over SSE |
| [Orchestrator](server/agent.ts) | Calls a provider with log length and previous tool results, validates actions and caps tool use |
| [Log tools](server/tools.ts) | Runs case-insensitive RE2 searches, line retrieval, time buckets and error grouping |
| [Verifier](server/verify.ts) | Validates the final report with Zod, checks evidence and sorts events in log order |

Each investigation stores the masked lines, title, mode, status, tool calls, results, report, rating, session identifier and creation time. A browser cookie scopes access. The history page lists the latest 50 records. MongoDB's TTL index schedules removal after 24 hours. Deletion can lag, and a browser session may expire sooner.

### Evidence and limits

- The agent receives bounded tool results. A short file may fit entirely inside a returned window. A search yields up to eight rows, a line range up to twelve and each excerpt up to 320 characters. Group and histogram outputs retain up to 20 entries.
- The Gemini adapter starts with a histogram and allows up to eight tool executions plus a final report call. It estimates request size before generation against a 24,000-token budget and debits reported usage. Malformed actions and exhausted budgets stop the run. The trace exposes calls and results.
- A cause and each timeline event must cite at least one excerpt. The verifier checks that the line was retrieved and the quote occurs on the masked line. Invalid references are flagged and lower confidence. Suggested checks are recommendations. **A matched quote cannot prove a diagnosis.** Confidence is qualitative.
- The API accepts up to 5 MiB, 50,000 lines and 8,192 characters per line. Run creation is limited to 12 requests per minute per IP. Histogram parsing assumes clock timestamps. Mixed time zones, interleaved requests and multiline stack traces can mislead the analysis.
- Masking handles common tokens, credentials, emails and IP formats on a best-effort basis. Remove confidential data yourself. The server receives the original input. Gemini receives masked results in live mode. Log text is untrusted, and prompt injection or incorrect model interpretations remain possible. The tools cannot execute commands.
- MongoDB leases recover interrupted jobs. This is a local-first application. Set up HTTPS, access controls for registration and AI costs, and resource quotas before exposing it to untrusted users.

## HTTP API

Keep the session cookie across requests. All paths below are relative to `/api`.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | /config | Returns whether live mode is configured |
| POST | /investigations | Accepts `{"title":"example","mode":"demo","log":"ERROR pool exhausted"}`, returns 202 with an ID |
| GET | /investigations | Lists session history |
| GET | /investigations/:id | Returns masked lines, steps, status and report |
| GET | /investigations/:id/events | Replays steps, then streams new steps and final status |
| PATCH | /investigations/:id | Accepts `{"feedback":1}` or `{"feedback":-1}` |
| DELETE | /investigations/:id | Removes the stored record |

See [additional API endpoints](docs/API.md) for sign-in, saved resolutions, statistical baselines and deployment checks. The API mode `demo` is the no-AI option in the UI.

## Verification

- `npm test` runs Node tests and Supertest against MongoDB. Set `TEST_MONGODB_URI` in your shell to override the default local test database. The integration test creates and deletes its own record.
- `node --test tests/core.test.ts` runs the isolated tool, redaction, citation, sample, loop and provider tests without MongoDB. The Gemini SDK test substitutes HTTP responses. No live API key was available for end-to-end provider verification.
- `npm run test:browser` uses Playwright with installed Chrome against a running app on port 4173. It exercises sample, upload and paste flows, evidence navigation, export, feedback, history and narrow-screen layouts. It refreshes both screenshots in this README.

- `node tests/walkthrough.mjs` exercises the local multi-service sample, replay, resolution matching and multi-file upload in Chrome. Set `APP_URL` for a different server.
- CI runs the production build and Node test suite against MongoDB 7. Browser checks run separately.

## Development tools and attribution

Codex wrote the application and tests. Code0 2.3.5 was used only through the VS Code extension's bundled local indexer. Its first catalog identified the redaction, log-query and verification functions. A later catalog listed seven Express routes, which were compared with the API source. The catalogs described the source structure. Runtime behavior was checked separately with automated tests. Code0 chat did not generate the implementation or tests.

## Groq and incident triage

Set `GROQ_API_KEY` in the server's ignored `.env` file and optionally set `GROQ_MODEL` (default `openai/gpt-oss-120b`). Restart, choose **Groq · live**, then run a sample. The browser never needs the key. Local mode stays selected by default so external analysis is opt-in.

The Groq adapter runs a local histogram, error search and context window first. It sends masked, deduplicated excerpts and metadata to Groq. The model can request up to two more searches or context windows using JSON actions before the final report. Each request has a 30-second timeout. Input sizing and usage accounting limit cost. Every action and report must pass the same schemas and evidence checks as the other providers. A failed request is surfaced as a failure, never silently replaced with a demo result.

Open **Compare incidents & trace requests** on a report.

- **Baseline comparison.** Choose another run from this browser. Inspect new, absent, increased and decreased patterns. The panel ranks the top 40 changes by absolute count difference. Click a current line number to inspect the first occurrence. Compare similar time windows and traffic volumes because counts are not rates. Normalization removes common timestamps and variable IDs, and may merge distinct errors.
- **Request tracing.** Search for a request, trace or correlation ID to follow interleaved events across components. Try `pay-a9` in the proxy sample. The view shows up to 25 matching IDs and the first 30 references per ID. Reused IDs can mix unrelated requests.
- Both operations run locally in the browser on masked records. Neither requires another model call. These are incident triage aids, not a replacement for authenticated multi-tenant monitoring.
