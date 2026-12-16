# Contributing

Thank you for helping improve Reset Planner.

## Before you start

Open an issue first for anything larger than a typo, so we can agree on the change.

## Project layout

```text
.claude-plugin/
  plugin.json        Plugin manifest
  marketplace.json   Lets users install from this repository
  icon.png           Plugin icon
skills/
  set/SKILL.md       Set, change, add or turn off reset times
  status/SKILL.md    Show the reset times
  stop/SKILL.md      Remove all reset times
tests/
  skills.test.mjs    Checks the skills and their time rules
```

## Develop and test

Requirements: Claude Code and Node.js 20 or later.

```bash
claude --plugin-dir .            # try your changes in a session
claude plugin validate .         # check the manifest and skills
npm test                         # run the tests
```

## Guidelines

- Write for users who are not technical. Replies talk about "your limit resets at ...", never about cron or tasks.
- Keep the safety rules in every skill: only touch tasks named `reset-planner ...`, never run a task, and use the one fixed prompt.
- When you change a time rule or an example in a skill, update `tests/skills.test.mjs` too.
- Add a line to `CHANGELOG.md` under an `Unreleased` heading.
