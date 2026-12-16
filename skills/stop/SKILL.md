---
name: stop
description: Turn off Reset Planner and remove all of its scheduled reset times. Use when the user runs /reset-planner:stop, or asks to stop, cancel, remove or turn off their automatic 5-hour limit resets.
---

# Stop Reset Planner

Use the tool behind the `/schedule` command (RemoteTrigger; find it with ToolSearch if it is deferred) to list the user's cloud scheduled tasks. Delete every task whose name starts with `reset-planner `, and nothing else. Never run a task.

If the user asked to stop only one time or one day ("stop the 16:00 reset"), delete only the matching task and keep the rest.

Cleanup from version 0.1: if `~/Library/LaunchAgents/dev.reset-planner.ping.plist` exists, run `launchctl bootout gui/$(id -u)/dev.reset-planner.ping` and delete that file.

Reply in at most two short lines, for example:

> Done. Your limit now resets 5 hours after your first message, as usual.
> To turn it back on, type /reset-planner:set.

If there was nothing to remove, say: "No reset times were set, so there was nothing to turn off." If the user declines the approval, say "Nothing was changed." If the tool is missing or refuses, say Reset Planner needs you signed in with your Claude Pro or Max account (type /login), or an up-to-date Claude app.
