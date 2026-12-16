---
name: status
description: Show when the user's Claude 5-hour usage limit is set to reset by Reset Planner. Use when the user runs /reset-planner:status, or asks when their limit, window or session resets, or what reset times they have set.
---

# Show the reset times

Use the tool behind the `/schedule` command (RemoteTrigger; find it with ToolSearch if it is deferred) to list the user's cloud scheduled tasks. Reset Planner owns only the tasks whose name starts with `reset-planner `. Only read them: never change, run or delete anything here.

For each owned task, work out the reset time from its schedule (`CRON_TZ=<zone> <minute> <hour> * * <days>`): reset = the scheduled time plus 4 hours 58 minutes. A sum past midnight lands on the next day, so move each day forward one. Days: `*` every day, `1-5` Monday to Friday, otherwise 0 is Sunday through 6 is Saturday.

Reply for someone who is not technical, in at most three short lines:

> Your 5-hour limit resets around 11:00 and 16:00, Monday to Friday (Rome time).
> Next reset: tomorrow around 11:00.
> To see how much you have used right now, type /usage.

If a task is turned off, say that time is paused. If there are no owned tasks, say: "No reset times are set. Type /reset-planner:set to choose one." If the scheduling tool is not available, say Reset Planner needs Claude Code signed in with a Pro or Max plan.
