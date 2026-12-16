# Smart Reset

Choose when your Claude 5-hour usage window resets.

Claude Pro, Max and Ultra plans meter usage in 5-hour windows that start with your first message. If you start working at 9:00, your window runs out mid-morning and resets at 14:00. Smart Reset sends one tiny Haiku message earlier in the day, at a time you pick, so the window opens before you sit down and resets when it suits you. For example, a ping at 06:02 makes the window reset at 11:00, and you get a fresh one for the rest of the day.

It installs into Claude Code as a plugin, in the terminal and in the Code tab of the Claude Desktop app. There is no separate app.

## What you get

- **A band above the prompt**: 5-hour usage, when the window resets and how long until then, the next scheduled ping, and whether your schedule is synced.
- **A schedule editor** (`/smart-reset`, or click the band): add as many times as you like. For each one, pick **Reset at** (when the window should end) or **Start at** (when it should open), the time, and the days of the week. Smart Reset warns you when a time falls inside an earlier window, because a ping there would not move the reset.
- **Two engines**:
  - **Cloud** (default): a Claude Code cloud scheduled task runs the ping on Anthropic's servers, so it works with your computer off. Needs a Pro, Max or Ultra plan.
  - **This Mac**: a launchd agent runs `claude -p --model haiku` on your Mac. It needs the Mac awake (macOS runs a missed ping when it wakes). Use it alone or together with the cloud.

## Install

Requires Claude Code v2.1.331 or later, signed in with a claude.ai plan.

```text
/plugin marketplace add jonny648/smart-reset
/plugin install smart-reset@smart-reset
```

Restart Claude Code, then run `/smart-reset`.

## Use

1. Run `/smart-reset`. Set your times and days, and pick an engine.
2. Press **Sync now**. Claude creates or updates the cloud scheduled tasks named `smart-reset ...` (you can see them at claude.ai/code/routines or with `/schedule list`) and installs the Mac agent if you chose it.
3. Check the band the next day: it shows when your window resets.

Commands:

| Command | What it does |
| :- | :- |
| `/smart-reset` | Open the editor |
| `/smart-reset status` | Print usage, the schedule and the sync state |
| `/smart-reset sync` | Sync without opening the editor |
| `/smart-reset:sync` | The skill that syncs cloud tasks (run by **Sync now**) |

## How it works

- The editor stores your schedule and writes `~/.claude/smart-reset/schedule.json`.
- **Cloud**: the `smart-reset:sync` skill makes your cloud scheduled tasks match that file, using Claude Code's own scheduled tasks feature (the one behind `/schedule`). Each task runs Haiku with a one-line prompt asking for the word OK. Cron times keep your time zone (`CRON_TZ=`), and fire 2 minutes past the minute you chose, because cloud runs exactly on the hour can start late.
- **Mac**: the plugin writes `~/.claude/smart-reset/ping.sh` and `~/Library/LaunchAgents/dev.smart-reset.ping.plist`, and loads it with `launchctl`. Choosing the cloud engine again removes it. Output goes to `~/.claude/smart-reset/ping.log`.
- Usage readings come from the same `rate_limits` data the Claude Code status line receives. They appear after the first reply in a session.

## Costs and limits

- Each ping is one short Haiku request, a very small part of your plan's usage. It counts toward your weekly limit like any other use.
- A ping only moves your reset when no window is open at that moment.
- Cloud scheduled tasks are a Claude Code research preview feature; their limits and behaviour can change.
- Anthropic does not document exactly how a window's start time is rounded. Check the reset time in the band after the first ping and adjust if needed.

## Development

```bash
claude --plugin-dir ./smart-reset   # load from a checkout
claude plugin validate ./smart-reset
cd smart-reset && claude plugin test           # mod tests
node --test tests/schedule.node.test.mjs       # scheduling logic tests
```

## Disclaimer

Smart Reset is an independent open source project. It is not made, endorsed or supported by Anthropic. "Claude" is a trademark of Anthropic. Use it under Anthropic's terms for your own account.

## License

MIT
