# From a failure to a reusable fix

```mermaid
flowchart LR
  files[Up to 10 files] --> merge[Timestamp merge and source references]
  merge --> api[Express validation and masking]
  api --> mongo[(MongoDB)]
  mongo --> lease[Worker lease]
  lease --> tools[Bounded log tools]
  tools <--> local[Local rules]
  tools <--> ai[Optional Groq or Gemini]
  tools --> verify[Schema and excerpt checks]
  verify --> mongo
  mongo --> sse[Event stream]
  sse --> ui[React explorer]
  ui --> stats[Local timeline, templates and regression]
  ui --> review[Human review]
  review --> memory[(Resolution records)]
  memory --> ui
```

## Reading the implementation

1. [Intelligence engine](../shared/intelligence.ts) parses events, preserves one-based source references during multi-file ingestion, and orders recognized timestamps in UTC. Unzoned times assume UTC, time-only events assume the same day, and undated rows sort last. Clock skew, reused IDs and missing timestamps can produce misleading order. The replay advances one event per tick at 1×, 2× or 5×. It does not simulate elapsed wall time.
2. A service field takes precedence over the file name. The engine correlates the first recognized request, trace or correlation ID on each line, then displays IDs spanning multiple services. This is observed order, not a causal graph. A template groups messages after replacing timestamps, recognized IDs and variable numbers with placeholders. Three-digit status-like numbers are preserved. Template length is limited to 180 characters. Normalization can merge different failures or split equivalent ones.
3. The spike detector uses each service's previous 5–30 active minutes. A spike requires at least the median plus the larger of three errors or 4.45 times the median absolute deviation. Unobserved minutes are excluded. Separately, the historical baseline compares the current 5xx share with the median of at least three qualifying prior windows among the last ten completed investigations. Each window needs 20 HTTP observations for that named service. It flags increases of two percentage points or more.
4. [Deployment checks](../server/regression.ts) use explicit status fields or recognized HTTP method, path and status sequences. P95 uses nearest rank on explicit millisecond fields. Review a release if 5xx share rises by at least two percentage points or P95 rises by more than 50% with at least 20 latency samples in both windows. A line is an observation. Duplicate request logging can skew results. Use comparable windows.
5. [Workers](../server/jobs.ts) atomically claim a running record with an absent or expired 90-second lease. An owner token fences writes. The worker renews every 25 seconds. A restart replays an interrupted investigation from scratch, up to three attempts. Two workers can run per process. External AI calls may repeat after a crash. Provider failures are terminal. Reopen the case to reconnect after a server restart.
6. [Accounts](../server/accounts.ts) use salted scrypt passwords and a random HTTP-only session cookie with a SHA-256 digest stored server-side. Session lookup checks expiry and logout invalidates the token. Guest identifiers and account IDs are separate. [Incident memory](../server/memory.ts) is owner-scoped and uniquely indexed per investigation. Resolved records require a human-entered cause and solution. Scores are Jaccard overlap of up to 50 error templates, rounded to a percentage. The top three positive matches from the last 100 resolved records are suggestions. Reopening a case removes it from recommendations.

## Data boundaries

Raw uploads reach Express for masking. Log documents expire after 24 hours via MongoDB TTL. Saved account notes, titles and normalized signatures persist independently until forgotten. Guest memory expires with the original investigation. Deleting a log does not erase the saved review. The library reports mean time from investigation creation to resolution among its latest 100 saved cases. This differs from outage duration.

Use synthetic data for demos. Before shared production deployment add HTTPS, access policy for registration and model spending, tenant quotas, centralized monitoring, backup and deletion procedures. Assignees are labels, not shared team permissions. This app investigates uploaded snapshots and does not collect live telemetry.
