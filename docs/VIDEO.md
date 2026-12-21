# LogSleuth · Video transcript

[Play the full demonstration](LogSleuth-demo.mp4) · English synthetic narration · Synthetic incident data

## 00:00 · Workspace

A checkout request fails. Which service failed first, and what fixed it last time? Let’s investigate with LogSleuth.

The guided tour walks through a sample incident without sending anything to an AI provider.

Open How it works for the feature guide, privacy options, and a short visual walkthrough.

Sign in before importing to keep saved fixes across sessions. Guest history stays separate, and logs expire after 24 hours.

## 00:30 · Ingest logs

Paste a log, drop files, or upload up to ten together. The combined limit is five mebibytes.

Here are three files from the gateway, payments, and database. LogSleuth merges them by timestamp and keeps the original file and line references.

Local mode uses rules. The server masks common credentials, emails and IP addresses. Always remove sensitive information yourself before uploading.

Click Investigate. The local engine identifies an exhausted database connection pool, even with AI switched off.

## 01:08 · Evidence

Select the cause citation. The highlighted line shows the pool was exhausted four seconds before the gateway returned a 502.

The verification count checks that cited quotes match retrieved log lines. It cannot establish causality. Read the suggested checks before acting.

Filter the log by request ID. Only events for this checkout remain, with their original line references.

The histogram counts errors by time bucket. The tool trace shows every search and context window behind the report.

Review the timeline in log order, then rate the report. Feedback is stored with this investigation.

## 01:49 · Replay and correlate

Open Incident replay. The shared trace connects the gateway, database and payment events. Their order is observable, even when the cause is uncertain.

Play at double speed, pause, or drag to an event. Watch the pool failures appear before the payment timeout and the failed checkout.

Three pool failures collapse into one recurring template. Their different trace IDs are normalized, and the link keeps the original evidence.

The database logged three errors in one minute. Its prior five active minutes had a median of zero. That change triggers the spike detector.

Search request trails by ID and use the matching line buttons to follow a single request through interleaved traffic.

## 02:34 · Resolve and reuse

Record the severity, assignee and investigation notes. Move from investigating to mitigated while checking whether service has recovered.

For this simulated resolution, enter a confirmed cause and a fix. Both are required before saving as resolved.

Export a Markdown postmortem with the diagnosis, line references, service trails and saved review.

Now run the checkout sample again. This time the incident library finds a previously confirmed fix.

One hundred percent means the normalized error signatures match. Verify the fix in this environment before reusing it.

History reopens reports. The incident library tracks open cases, resolved cases and mean resolution time. You can also forget saved records.

## 03:26 · Release checks

For release testing, we loaded three healthy windows with forty responses each. The new release has a ten percent server error rate.

Choose a baseline. Both windows have forty requests. Four now fail, and the ninety-fifth percentile latency climbs from 120 to 620 milliseconds.

The rollout warning flags the regression. The deployment check API applies the same thresholds in a build pipeline, without making an AI call.

## 03:57 · Practice lab

Try sample logs opens three downloadable investigations. They cover a failed deployment, repeated worker restarts and database timeouts.

Run the deployment case. Among more than a thousand lines, the analyzer finds a missing environment setting behind the proxy errors.

Reveal the separate answer key to compare your findings. It explains the expected cause, the fix, and unrelated warnings.

Line 321 identifies the missing Redis configuration. The evidence link takes you straight to that line in the log explorer.

## 04:34 · Optional AI

For a second opinion, select Groq. Gemini is another option when configured. Only use external analysis with logs you are authorized to share.

Here is the same checkout outage with Groq. The agent receives masked tool results and can request more context within a fixed budget.

Compare the model’s explanation with the source lines. The same citation checks apply in both modes.

To try LogSleuth, start with the checkout sample in local mode. Trace the failure, check the evidence, and save a fix for the next incident.
