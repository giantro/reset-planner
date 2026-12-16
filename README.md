# Reset Planner

Choose when your Claude 5-hour usage window resets.

On the Claude Pro and Max plans, usage has a 5-hour session limit: the window opens with your first message and resets 5 hours later ([Anthropic: usage limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)). If you start working at 9:00, you can run out mid-morning and wait until 14:00. Reset Planner sends one tiny Haiku message earlier, at a time you pick, so the window is already open when you sit down and resets when it suits you. For example, a ping at 06:02 opens a window that resets at about 11:00, and the next window covers your afternoon.

**Who it is for**: Pro and Max subscribers. Verified Ultra accounts have no 5-hour limit, only weekly limits, so Reset Planner does nothing useful for them; an Ultra account still waiting for verification has a temporary 5-hour limit and can use it until then ([Anthropic: Ultra plan](https://support.claude.com/en/articles/17728952-what-is-the-ultra-plan)). Team and Enterprise seats that have a 5-hour limit can use it where the organization allows cloud scheduled tasks. Reset Planner never raises your total usage: weekly limits stay exactly the same.

It installs into Claude Code as a plugin, in the terminal and in the Code tab of the Claude Desktop app. There is no separate app.

## What you get

- **A band above the prompt**: 5-hour usage, when the window resets and how long until then, the next scheduled ping, and whether your schedule is synced. On an account without a 5-hour limit it says so.
- **A schedule editor** (`/reset-planner`, or click the band): add as many times as you like. For each one, pick **Reset at** (when the window should end) or **Start at** (when it should open), the time, and the days of the week. Reset Planner warns you when a time falls inside an earlier window, because a ping there would not move the reset.
- **Two engines**:
  - **Cloud** (default): a Claude Code cloud scheduled task runs the ping on Anthropic's servers, so it works with your computer off. Cloud scheduled tasks are available on Pro, Max, Ultra, Team and Enterprise plans ([docs](https://code.claude.com/docs/en/routines)).
  - **This Mac**: a launchd agent runs `claude -p --model haiku` on your Mac. It needs the Mac on. If the Mac is asleep at ping time, macOS runs the ping when it wakes, which opens the window later than planned. Use it alone or together with the cloud.

## Install

Requires Claude Code v2.1.331 or later (built and validated with v2.1.348), signed in with your claude.ai account.

```text
/plugin marketplace add jonny648/reset-planner
/plugin install reset-planner@reset-planner
```

Claude Code reloads plugins after the install; if `/reset-planner` does not appear, run `/reload-plugins`. Auto-update is off by default for third-party marketplaces, so to update later run `/plugin`, open **Marketplaces**, select `reset-planner` and choose **Update marketplace**.

## Use

1. Run `/reset-planner`. Set your times and days, and pick an engine.
2. Press **Sync now**. Claude creates or updates the cloud scheduled tasks named `reset-planner ...` (you can see them at claude.ai/code/routines or with `/schedule list`) and installs the Mac agent if you chose it.
3. Check the band after the first ping: it shows when your window resets. Approve the scheduling tool the first time Claude asks.

Commands:

| Command | What it does |
| :- | :- |
| `/reset-planner` | Open the editor |
| `/reset-planner status` | Print usage, the schedule and the sync state |
| `/reset-planner sync` | Sync without opening the editor |
| `/reset-planner:sync` | The skill that syncs cloud tasks (run by **Sync now**) |

## How it works

- The editor stores your schedule and writes `~/.claude/reset-planner/schedule.json`.
- **Cloud**: the `reset-planner:sync` skill makes your cloud scheduled tasks match that file, using Claude Code's own scheduled tasks feature (the one behind `/schedule`). Each task runs Haiku with a one-line prompt asking for the word OK. Cron times keep your time zone (`CRON_TZ=`), and fire 2 minutes past the minute you chose, because cloud runs exactly on the hour can start late.
- **Mac**: the plugin writes `~/.claude/reset-planner/ping.sh` and `~/Library/LaunchAgents/dev.reset-planner.ping.plist`, and loads it with `launchctl`. Choosing the cloud engine again removes it. Output goes to `~/.claude/reset-planner/ping.log`.
- Usage readings come from the same `rate_limits` data the Claude Code status line receives ([docs](https://code.claude.com/docs/en/statusline)). They appear after the first reply in a session, and Reset Planner remembers the last reading between sessions.

## Costs and limits

- Each ping is one short Haiku request. A cloud ping runs as a small Claude Code cloud session, so it probably uses a little more than a chat message. Scheduled tasks draw on your subscription usage the same way interactive sessions do, including your weekly limit.
- A ping only moves your reset when no window is open at that moment.
- Cloud scheduled tasks are a Claude Code research preview feature; their limits and behaviour can change.
- Anthropic documents that the window starts with your first message, but not whether the start is rounded. Check the reset time in the band after the first ping and adjust if needed.
- Cloud runs can start a few minutes late, and cloud tasks cannot run more often than once an hour.

## Security

- The ping can only answer in text: it runs Haiku with no tools, no MCP servers and no saved session (`--tools '' --strict-mcp-config --no-session-persistence`), and the cloud tasks use one fixed prompt.
- The sync skill treats `schedule.json` as data. It checks every task name, cron line and prompt against fixed patterns before it touches your cloud tasks, and it only ever changes tasks whose name starts with `reset-planner `.
- Time zones, paths and commands written into cron lines, `ping.sh` and the launchd file are validated and quoted, and tests run hostile values through a real shell to prove nothing executes.
- Nothing leaves your machine except the scheduled tasks you sync to your own Claude account.

## Development

```bash
claude --plugin-dir ./reset-planner   # load from a checkout
claude plugin validate ./reset-planner
cd reset-planner && claude plugin test           # mod tests (pane and command)
node --test tests/schedule.node.test.mjs       # scheduling logic tests
```

## Disclaimer

Reset Planner is an independent open source project. It is not made, endorsed or supported by Anthropic. "Claude" is a trademark of Anthropic. Use it under Anthropic's terms for your own account.

## License

MIT
