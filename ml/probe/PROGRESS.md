# Pulse AI probe: where we stopped (2026-12-14)

Paused by the owner until Tuesday.

## Done
- PR 30 merged (AI changes site data, snapshot, check/plan modes).
- 54 student cases (ml/probe/questions.json: ru, kk, en, tricky; multi-turn) run once on the Mac.
  Problems found: actions claimed without tool calls, wrong dates for named weekdays,
  set_reminder overwrote existing reminders, no task edit, topic explanations, Russian answers
  to en/kk students, remember misuse, cut-off long answers, contradictory grade answers.
- PR 31 (this branch, CI green, not merged): guards for all of the above
  (wrongDate, CLAIMS_ACTION nudge then free helper, update_task, create_reminder/move_reminder,
  turnHints: language/explain/grade facts/bulk confirm, remember filter, trimToComplete, reminder ids in snapshot).
  probe_agent.py mirrors the hints (not wrongDate / claims nudge).

## Next
1. Re-run the 54 cases on the Mac (RC session in ~/nis-pulse):
   `git fetch origin claude/project-thread-254mdy && mkdir -p /tmp/probe && for f in probe_agent.py agent-fixture.json questions.json; do git show FETCH_HEAD:ml/probe/$f > /tmp/probe/$f; done && cd /tmp/probe && PROBE_QUESTIONS=questions.json python3 probe_agent.py > results2.jsonl`
   (model server 127.0.0.1:8080 must be up; requests are sequential.) The second run was started
   2026-12-14 and stopped before results came back.
2. Compare with the first run, fix what is still bad, then send the owner a merge card for PR 31.
