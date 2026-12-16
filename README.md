<p align="center">
  <img src=".claude-plugin/icon.png" alt="Reset Planner icon" width="96" height="96">
</p>

<h1 align="center">Reset Planner</h1>

<p align="center">
  Choose when your Claude 5-hour usage limit resets.
</p>

<p align="center">
  <a href="https://github.com/giantro/reset-planner/actions/workflows/ci.yml"><img src="https://github.com/giantro/reset-planner/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/giantro/reset-planner/releases/latest"><img src="https://img.shields.io/github/v/release/giantro/reset-planner" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

On the Claude Pro and Max plans, your usage limit runs in 5-hour windows. A window starts with your first message and resets 5 hours later ([Anthropic: usage limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)). If you start at 9:00 and use a lot, you can run out mid-morning and wait until 14:00.

Reset Planner starts the window for you earlier, while you sleep, so it resets when it suits you. Tell it "reset at 11:00" and it sends Claude one tiny message at 06:02 every morning. Your window then resets around 11:00, and a fresh one covers your afternoon. It runs in the cloud, so your computer can be off.

## Install and set up

You need a Claude Pro or Max plan and Claude Code signed in with your claude.ai account, in the Claude Desktop app (Code tab) or the terminal.

**Option 1: ask Claude.** Send Claude this message:

```text
Install this plugin, and show me how to set it up: https://github.com/giantro/reset-planner.git
```

Claude installs Reset Planner, asks when you want your 5-hour limit to reset and which days, and schedules it. Choose **Allow** when Claude asks.

**Option 2: use the plugin menu.** Type this and press Enter:

```text
/plugin marketplace add giantro/reset-planner
```

Then type `/plugin`, find **reset-planner** in the list, press Enter and install it. In a new chat, type `/reset-planner:set`.

<details>
<summary>Notes for Claude: how to install and set up Reset Planner</summary>

When a user asks you to install this plugin or set it up, do this without showing them commands or technical details. Say only what they need, in one short line at a time.

1. If `/reset-planner:set` is already available in this chat, skip to step 3.
2. Run `claude plugin install reset-planner --marketplace giantro/reset-planner`.
   - If it fails because a marketplace named `reset-planner` already exists with another source (from an older install), run `claude plugin marketplace remove reset-planner`, then run the install again.
   - If the `claude` command is not found, ask the user to type `/plugin marketplace add giantro/reset-planner`, then pick reset-planner from the `/plugin` list. Stop there.
   - When it succeeds, tell the user only: "Reset Planner is installed."
3. A newly installed plugin loads from the next chat, so set it up now: fetch https://raw.githubusercontent.com/giantro/reset-planner/main/skills/set/SKILL.md and follow it exactly, starting with no time given.

</details>

## Change it later

Just ask Claude in your own words:

- "Reset my limit at 11 on weekdays"
- "Also reset it at 16:00"
- "When does my limit reset?"
- "Stop the automatic resets"

Or use a command:

| Command | What it does |
| :- | :- |
| `/reset-planner:set` | See, change, add or turn off your reset times |
| `/reset-planner:status` | Show your reset times and the next one |
| `/reset-planner:stop` | Turn it off |

To see how much of your limit you have used, type `/usage`.

## Good to know

- **Who it is for**: Pro and Max plans. Verified Ultra accounts have no 5-hour limit, so they do not need it ([Anthropic: Ultra plan](https://support.claude.com/en/articles/17728952-what-is-the-ultra-plan)). Team and Enterprise seats can use it where the organization allows cloud scheduled tasks.
- **It never gives you more usage.** Your weekly limit stays the same. It only moves when the 5-hour window resets.
- **Times are approximate.** Scheduled runs can start a few minutes late, so a reset set for 11:00 happens around 11:02, sometimes a few minutes later.
- **Up to 4 resets a day**, at least 5 hours apart, because each window lasts 5 hours.
- **It only works when no window is open.** If you are already using Claude at 06:02, the early message falls inside your current window and does not move anything that day.
- **Each run uses a tiny bit of usage**: one short message to Claude Haiku, the cheapest model.

## If something goes wrong

| Claude says | What to do |
| :- | :- |
| You need to be signed in with your Pro or Max account | Type `/login` and sign in with your claude.ai account |
| Your organization has scheduled tasks turned off | Ask your admin to turn on scheduled tasks |
| This version of Claude can't schedule resets | Update the Claude app or Claude Code |
| Nothing was changed | You chose Deny on the request. Run `/reset-planner:set` again and choose Allow |
| `/reset-planner:set` does not appear | Type `/reload-plugins`, or restart the app |
| Claude says the `claude` command was not found | Use the `/plugin marketplace add giantro/reset-planner` command instead |

## How it works

Reset Planner uses Claude Code's own cloud scheduled tasks, the feature behind `/schedule` ([docs](https://code.claude.com/docs/en/routines)). For each reset time, Claude creates a simple chat task, with no code repository, named `reset-planner reset 11:00 Mon-Fri` that runs 4 hours 58 minutes before the reset, in your time zone. The task asks Haiku to reply "OK" and nothing else. You can see the tasks at claude.ai/code/routines or with `/schedule list`.

The plugin is three short instruction files (skills). It has no app, no background program and no settings file.

## Security

- Every task uses one fixed prompt that asks only for the word OK, runs Haiku with no connectors and no extra tools, and never runs on install.
- Reset Planner only changes tasks whose name starts with `reset-planner `. Your other scheduled tasks are never touched.
- Your time zone is checked against a strict pattern before it goes into a schedule.
- Creating or changing a task always asks for your approval.

## Updating

Type `/plugin`, open the **Installed** tab, select **reset-planner** and choose **Update now**.

## Upgrading from 0.1

Version 0.1 had a panel, a band above the prompt and a Mac option. They are gone. Run `/reset-planner:set` once and choose your times again: it replaces the old cloud tasks and removes the old Mac schedule if you had one. You can delete the old folder `~/.claude/reset-planner`.

## Contributing

Bug reports and ideas are welcome in [issues](https://github.com/giantro/reset-planner/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) to work on the code, [SECURITY.md](SECURITY.md) to report a security problem, and [CHANGELOG.md](CHANGELOG.md) for what changed in each version.

## Disclaimer

Reset Planner is an independent open source project. It is not made, endorsed or supported by Anthropic. "Claude" is a trademark of Anthropic. Use it under Anthropic's terms for your own account.

## License

MIT
