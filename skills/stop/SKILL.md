---
name: stop
description: Turn off Reset Planner and remove all of its scheduled reset times. Use when the user runs /reset-planner:stop, or asks to stop, cancel, remove or turn off their automatic 5-hour limit resets.
---

# Stop Reset Planner

Use the tool behind the `/schedule` command (RemoteTrigger; find it with ToolSearch if it is deferred) to list the user's cloud scheduled tasks. Delete every task whose name starts with `reset-planner `, and nothing else. Never run a task.

If the user asked to stop only one time or one day ("stop the 16:00 reset"), delete only the matching task and keep the rest.

Cleanup from version 0.1: if `~/Library/LaunchAgents/dev.reset-planner.ping.plist` exists, run `launchctl bootout gui/$(id -u)/dev.reset-planner.ping` and delete that file.

Reply in one short line, for example: "Done. Your limit now resets 5 hours after your first message, as usual." If there was nothing to remove, say no reset times were set.
