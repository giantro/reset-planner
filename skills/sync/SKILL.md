---
name: sync
description: Sync the Reset Planner schedule to Claude Code cloud scheduled tasks. Use when the user runs /reset-planner:sync, presses Sync now in the Reset Planner pane, or asks to apply, update or remove their Reset Planner pings.
---

# Sync Reset Planner to cloud scheduled tasks

Reset Planner opens the user's 5-hour usage window at chosen times by sending one tiny Haiku message on a schedule. The plugin's pane writes the wanted schedule to a file. Your job is to make the user's cloud scheduled tasks match that file exactly, then record the result. Keep the conversation short: this is a background chore, not a discussion.

## 1. Read the plan

Read `schedule.json` in the Reset Planner folder:

- `$CLAUDE_CONFIG_DIR/reset-planner/schedule.json` when that variable is set
- otherwise `~/.claude/reset-planner/schedule.json`

It holds `tasks`, a list of `{ name, cron, prompt }`, plus `model`, `engine` and `hash`. If the file is missing, tell the user to open `/reset-planner`, set a time and press **Sync now**, then stop.

An empty `tasks` list is valid. It means the user chose the local engine only, or turned every time off, so all Reset Planner cloud tasks must be removed.

## 2. Compare with the cloud

Use the same tool the built-in `/schedule` command uses to manage cloud scheduled tasks (RemoteTrigger; search for it with ToolSearch if it is deferred). List the user's cloud scheduled tasks. Reset Planner owns every task whose name starts with `reset-planner `. Leave every other task alone.

For each task in the plan:

- If an owned task has the same `name`: update it so its schedule is exactly `cron`, its prompt is exactly `prompt`, and it is enabled.
- Otherwise create it with:
  - name: `name`
  - schedule: `cron`, exactly as written. It already carries `CRON_TZ=` and an off-the-hour minute, so do not convert it to UTC or move the minute.
  - prompt: `prompt`, exactly as written
  - model: Claude Haiku, the cheapest model offered (the file's `model` field says `haiku`)
  - a fresh session on each run, no connectors, and notifications off
  - if a repository is required, use the user's copy of the `reset-planner` repository when they have one, or else the repository of the current folder. Ask the user only if neither exists.

Then delete every owned task whose name is not in the plan.

Do not run any of the tasks now. Running one would open a usage window immediately.

If the scheduling tool is not available in this session, tell the user in one line that cloud sync needs Claude Code signed in with a claude.ai plan that includes cloud scheduled tasks (Pro, Max, Ultra, or Team and Enterprise where the organization allows them), and that they can still use the local engine on a Mac. Then stop without writing the state file.

## 3. Record the result

Write `sync-state.json` next to `schedule.json`:

```json
{
  "hash": "<the plan's hash>",
  "syncedAt": "<now, ISO 8601>",
  "tasks": [{ "name": "...", "id": "<task id>", "cron": "..." }]
}
```

The Reset Planner band reads this file to show **Synced**. Write it only when every create, update and delete succeeded.

## 4. Report

Reply in at most three short lines: how many tasks were created, updated and removed, and when the next ping fires in the user's time zone. Mention anything that failed.
