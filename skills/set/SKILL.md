---
name: set
description: Set or change when the user's Claude 5-hour usage limit resets. Use when the user runs /reset-planner:set, or asks in plain words to reset their 5-hour limit, window or session at a time, such as "reset my limit at 11", "make my session reset at 2pm on weekdays" or "also reset at 16:00".
argument-hint: "[time and days, e.g. 11:00 weekdays]"
allowed-tools: Bash(readlink /etc/localtime)
---

# Set the reset time

The user wants their 5-hour usage limit to reset at a time they choose. You do this with cloud scheduled tasks: each one sends Claude Haiku a one-word message 4 hours 58 minutes before the reset, which opens a new 5-hour window that ends at the chosen time. The tasks run on Anthropic's servers, so they work with the computer off.

Write every reply for someone who is not technical. Never mention cron, tasks, Haiku, pings or time zones unless the user asks. Talk only about "your limit resets at ...". Keep the whole exchange short.

## 1. Get the times

Read the reset times and days from the user's words or the command's arguments (`$ARGUMENTS`). Accept forms like `11`, `11:00`, `11am`, `2:30pm`, `14:30`, and days like weekdays, every day, weekends, or named days.

If no time was given, ask one question with the AskUserQuestion tool:

- Question: "When should your 5-hour limit reset?"
- Options: "11:00", "12:00", "13:00". The user can type another time.

If no days were given, ask: "Which days?" with options "Weekdays" and "Every day". Do not ask anything else.

If the user said "also" or "add", keep the reset times they already have (step 3 finds them). Otherwise the new times replace the old ones.

## 2. Check the times

- Round each time to the nearest minute in 24-hour form, `HH:MM`.
- At most 4 reset times a day. Two resets must be at least 5 hours apart, because a window lasts 5 hours: a second reset inside the first window cannot happen. If two are closer, say so in one line and suggest the earliest time that works (the first plus 5 hours).

## 3. Find the user's time zone and current plan

- Time zone: run `readlink /etc/localtime` and take the part after `zoneinfo/`, for example `Europe/Rome`. On Windows, or if that fails, use the zone you know from the conversation, or ask "Which city's time should I use?" The zone must match `^[A-Za-z]+(/[A-Za-z0-9_+-]+){0,2}$`.
- Current plan: use the tool behind the `/schedule` command (RemoteTrigger; find it with ToolSearch if it is deferred) to list the user's cloud scheduled tasks. Reset Planner owns only the tasks whose name starts with `reset-planner `. Never change, run or delete any other task.

If the scheduling tool is not available, tell the user in one line that Reset Planner needs Claude Code signed in with a Pro or Max plan, then stop.

## 4. Work out each task

For each reset time R and its days:

- Ping time = R minus 4 hours 58 minutes. Example: reset 11:00 gives ping 06:02; reset 16:30 gives 11:32.
- If R is before 04:58, the ping falls on the previous day: ping = R plus 19 hours 2 minutes, and each day moves back one (Monday becomes Sunday). Example: reset 03:00 on weekdays gives ping 22:02 Sunday to Thursday.
- Days in cron: every day `*`, Monday to Friday `1-5`, otherwise numbers joined by commas, with 0 for Sunday through 6 for Saturday.
- Schedule: `CRON_TZ=<zone> <ping minute> <ping hour> * * <days>`, for example `CRON_TZ=Europe/Rome 2 6 * * 1-5`. Write the minute and hour without leading zeros.
- Name: `reset-planner reset <HH:MM> <days in words>`, for example `reset-planner reset 11:00 Mon-Fri`.
- Prompt, always exactly this and nothing else: `This is an automatic Reset Planner ping that opens a new usage window. Reply with only the word OK. Do not use any tools or read any files.`
- Model: Claude Haiku. A fresh session each run, no connectors, no repository unless the tool requires one (then use the current folder's repository), no extra tools or permissions, and notifications off.

## 5. Apply

Create a task for each reset time that has no matching owned task, update owned tasks whose schedule changed, and delete owned tasks that are no longer wanted. Never run a task now: that would start a window immediately.

Cleanup from version 0.1: if `~/Library/LaunchAgents/dev.reset-planner.ping.plist` exists, run `launchctl bootout gui/$(id -u)/dev.reset-planner.ping` and delete that file, then tell the user the old Mac schedule was removed.

## 6. Confirm

Reply in one or two short lines, for example:

> Done. Your 5-hour limit will reset around 11:00 and 16:00, Monday to Friday (Rome time). The first one is tomorrow at 11:00.

Say "around", because scheduled runs can start a few minutes late. If anything failed, say what failed in plain words.
