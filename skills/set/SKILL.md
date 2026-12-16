---
name: set
description: Set, change, add or review when the user's Claude 5-hour usage limit resets. Use when the user runs /reset-planner:set, or asks in plain words to reset their 5-hour limit, window or session at a time, such as "reset my limit at 11", "make my session reset at 2pm on weekdays" or "also reset at 16:00".
argument-hint: "[time and days, e.g. 11:00 weekdays]"
allowed-tools: Bash(readlink /etc/localtime)
---

# Set the reset time

The user wants their 5-hour usage limit to reset at a time they choose. You do this with cloud scheduled tasks: each one sends Claude Haiku a one-word message 4 hours 58 minutes before the reset, which opens a new 5-hour window that ends at the chosen time. The tasks run on Anthropic's servers, so they work with the computer off.

## How to talk

The user may not be technical. Follow these rules in every message:

- Talk only about "your limit resets at ...". Never mention cron, tasks, Haiku, pings, time zones, repositories or tools unless the user asks.
- Show times as 24-hour time and, the first time, in words too: "11:00 (11 in the morning)".
- One or two short lines per message. No headings, no tables.
- End the final message with what they can do next (step 7).

## 1. Find the current plan

Use the tool behind the `/schedule` command (RemoteTrigger; find it with ToolSearch if it is deferred) to list the user's cloud scheduled tasks. Reset Planner owns only the tasks whose name starts with `reset-planner `. Never change, run or delete any other task. Work out each owned task's reset time as its scheduled time plus 4 hours 58 minutes.

If the tool is missing or refuses, stop and give the matching plain fix in one line:

- Not signed in, or signed in with an API key: "Reset Planner needs you signed in with your Claude Pro or Max account. Type /login, then try again."
- Team or Enterprise with scheduled tasks turned off: "Your organization has scheduled tasks turned off. Ask your admin to turn them on."
- Anything else: "This version of Claude can't schedule resets. Update the Claude app or Claude Code, then try again."

## 2. Work out what the user wants

- **The user gave a time** (in the command or in their words): go to step 3.
- **No time, and nothing is set yet**: first tell the user in one sentence: "Reset Planner starts your 5-hour window early, so it resets at a time that suits your day." Then ask with the AskUserQuestion tool. Question: "When should your 5-hour limit reset?" Options, in this order:
  - "11:00" with description "Fresh limit before lunch (most popular)"
  - "13:00" with description "Fresh limit after lunch"
  - "11:00 and 16:00" with description "Two fresh limits in one workday"
  The user can also type their own time.
- **No time, and times are already set**: say what is set in one line, then ask "What would you like to do?" with options "Change the time", "Add another time", "Turn it off". "Turn it off" means: follow the stop skill's steps (delete every owned task) and reply as it does.

If no days were given, ask "Which days?" with options "Monday to Friday" and "Every day". Ask nothing else.

"Also", "add" or "another" keeps the times already set. Otherwise the new times replace them.

## 3. Read the times

- Accept `11`, `11:00`, `11am`, `2:30pm`, `14:30`, `noon`, `half past 2`.
- A bare hour with no am or pm: 7 to 11 is morning, 12 is noon, 1 to 6 is afternoon (13:00 to 18:00).
- Any other bare hour (8pm, midnight, 3 at night) is unusual: confirm it once in words ("3 at night, right?") before going on.
- Days: weekdays, every day, weekends, or named days.
- At most 4 reset times a day, at least 5 hours apart, because each window lasts 5 hours. If two are closer, say so in one line and offer the earliest time that works (the first plus 5 hours).

## 4. Find the time zone

Run `readlink /etc/localtime` and take the part after `zoneinfo/`, for example `Europe/Rome`. On Windows, or if that fails, use a city the user has mentioned, or ask "Which city's time should I use?" The zone must match `^[A-Za-z]+(/[A-Za-z0-9_+-]+){0,2}$`.

## 5. Work out each task

For each reset time R and its days:

- Ping time = R minus 4 hours 58 minutes. Example: reset 11:00 gives ping 06:02; reset 16:30 gives 11:32.
- If R is before 04:58, the ping falls on the previous day: ping = R plus 19 hours 2 minutes, and each day moves back one (Monday becomes Sunday). Example: reset 03:00 on weekdays gives ping 22:02 Sunday to Thursday.
- Days in cron: every day `*`, Monday to Friday `1-5`, otherwise numbers joined by commas, with 0 for Sunday through 6 for Saturday.
- Schedule: `CRON_TZ=<zone> <ping minute> <ping hour> * * <days>`, for example `CRON_TZ=Europe/Rome 2 6 * * 1-5`. Write the minute and hour without leading zeros.
- Name: `reset-planner reset <HH:MM> <days in words>`, for example `reset-planner reset 11:00 Mon-Fri`.
- Prompt, always exactly this and nothing else: `This is an automatic Reset Planner ping that opens a new usage window. Reply with only the word OK. Do not use any tools or read any files.`
- Model: Claude Haiku. No repository, so it runs as a simple chat task. If the tool insists on a repository, use the current folder's repository, and if there is none, tell the user in one line that scheduling needs a GitHub connection on this account and stop. No connectors, no extra tools or permissions, notifications off.

## 6. Apply

Before the first change, tell the user in one line: "You'll see a request to schedule this. Choose Allow."

Create a task for each new reset time, update owned tasks whose schedule changed, and delete owned tasks that are no longer wanted. Never run a task now: that would start a window immediately.

Cleanup from version 0.1: if `~/Library/LaunchAgents/dev.reset-planner.ping.plist` exists, run `launchctl bootout gui/$(id -u)/dev.reset-planner.ping` and delete that file.

If the user declines the approval, say "Nothing was changed." and stop.

## 7. Confirm

Reply in at most three short lines:

> Done. Your 5-hour limit will reset around 11:00 and 16:00, Monday to Friday (Rome time).
> The first reset is tomorrow around 11:00.
> To change it, type /reset-planner:set. To turn it off, type /reset-planner:stop.

If you were following these instructions right after installing the plugin, add: "From your next chat, Reset Planner's commands also appear when you type /."

Say "around": scheduled runs can start a few minutes late. Name the first reset's day: today only if its ping time has not passed yet. If anything failed, say what failed in plain words and what to do.
