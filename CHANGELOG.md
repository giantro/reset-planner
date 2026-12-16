# Changelog

All notable changes to Reset Planner are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- Install and setup in one message to Claude: "Install this plugin, and show me how to set it up" with the repository link. Claude installs the plugin and sets the reset time in the same chat, with no reload, and quietly replaces a marketplace left by an older install. The plugin menu stays as the second option. Update section added.
- First-time setup opens with one sentence on what Reset Planner does.
- The repository moved to `giantro/reset-planner`.

## [0.2.1] - 2026-12-16

### Changed

- `/reset-planner:set` is the single starting point. The first time, it asks when the limit should reset and suggests 11:00, 13:00, or 11:00 and 16:00. Later, it shows the times already set and offers to change, add or turn them off.
- Bare hours are read as working hours: 7 to 11 is morning, 1 to 6 is afternoon. Unusual times are confirmed before anything is scheduled.
- Claude says "Choose Allow" before the approval request appears. A declined request reports that nothing changed.
- Every final reply says what to type next.
- Cloud tasks are created as simple chat tasks, without a code repository.

### Added

- Plain fixes for common errors: not signed in, scheduled tasks turned off by an organization, or an outdated app.
- Troubleshooting table in the README.

## 0.2.0 - 2026-12-16

### Changed

- Rebuilt as three commands, `/reset-planner:set`, `/reset-planner:status` and `/reset-planner:stop`, which also respond to plain requests such as "reset my limit at 11".
- The cloud scheduled tasks are the only saved state. There is no settings file and no sync step.

### Removed

- The schedule panel, the band above the prompt and the Mac engine.

## 0.1.0 - 2026-12-16

### Added

- First release: a schedule panel, a usage band above the prompt, cloud and Mac engines, and a sync command.

[0.2.1]: https://github.com/giantro/reset-planner/releases/tag/v0.2.1
