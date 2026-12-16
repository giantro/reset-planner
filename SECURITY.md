# Security policy

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through [GitHub security advisories](https://github.com/jonny648/reset-planner/security/advisories/new). You can expect a first reply within 7 days.

## What Reset Planner can do

Reset Planner is a set of instructions (skills) for Claude Code. It runs no code of its own. When you ask it to, Claude:

- lists, creates, updates or deletes cloud scheduled tasks in your own claude.ai account, and only tasks whose name starts with `reset-planner `;
- runs `readlink /etc/localtime` to read your time zone;
- on macOS, removes the schedule left by version 0.1 if it exists.

Every scheduled task sends one fixed message asking Claude Haiku to reply "OK", with no connectors and no extra tools. Claude Code asks for your approval before any task is created, changed or deleted.
