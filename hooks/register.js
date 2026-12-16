// Reset Planner: choose when your Claude 5-hour usage window resets, and let a
// tiny scheduled Haiku message open the window at the right moment.
//
// This module draws the band above the prompt and the /reset-planner pane,
// keeps the schedule, installs the optional local engine on macOS, and hands
// cloud syncing to the reset-planner:sync skill.

import {
  DAY_LETTER,
  MAX_SLOTS,
  WEEK,
  WINDOW_MINUTES,
  clockTime,
  defaultConfig,
  describeDays,
  desiredCloudTasks,
  fireFor,
  formatDuration,
  formatTime,
  launchdPlist,
  localEntries,
  nextFire,
  nextSlotId,
  normalizeConfig,
  overlaps,
  pad2,
  parseTime,
  pingScript,
  scheduleHash,
  sessionStartMinutes,
  uniqSorted,
} from './schedule.js'

const PANE = 'reset-planner'
const PANE_SPEC = { id: PANE, title: 'Reset Planner', focus: true, closeOnEscape: true }
const LAUNCHD_LABEL = 'dev.reset-planner.ping'
const TICK_MS = 60_000

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: pad2(h), label: pad2(h) }))
const MINUTES = Array.from({ length: 12 }, (_, i) => ({ value: pad2(i * 5), label: pad2(i * 5) }))
const MODES = [
  { value: 'reset', label: 'Reset at' },
  { value: 'start', label: 'Start at' },
]
const ENGINES = [
  { value: 'cloud', label: 'Cloud (works with the computer off)' },
  { value: 'local', label: 'This Mac only (needs it on)' },
  { value: 'both', label: 'Cloud and this Mac' },
]

// Working copies. The schedule lives in $.store (shared by local sessions) and
// in schedule.json, which the sync skill reads.
let cfg = null
let planHash = ''
let five = null // { percentUsed, resetsAt } or { none: true }
let seven = null
let synced = null // contents of sync-state.json
let notice = ''
let busy = false

// ---------------------------------------------------------------- storage

async function baseDir($) {
  const configDir = await $.env.get('CLAUDE_CONFIG_DIR')
  if (configDir) return configDir + '/reset-planner'
  return ((await $.env.get('HOME')) || '.') + '/.claude/reset-planner'
}

function localTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

function setConfig(next) {
  cfg = next
  planHash = scheduleHash(cfg)
}

// Read the schedule again from the store, which other sessions may have changed.
async function loadConfig($) {
  const tz = localTimezone()
  setConfig(normalizeConfig((await $.store.get('config')) ?? defaultConfig(tz), tz))
}

async function loadState($) {
  await loadConfig($)
  const limits = (await $.store.get('limits')) ?? {}
  five = limits.five ?? null
  seven = limits.seven ?? null
  await readSync($)
}

async function readSync($) {
  const path = (await baseDir($)) + '/sync-state.json'
  try {
    synced = (await $.fs.exists(path)) ? JSON.parse(await $.fs.read(path)) : null
  } catch {
    synced = null
  }
}

const isSynced = () => Boolean(synced && synced.hash === planHash)

// Apply a change to the latest stored schedule, then save it and the plan file.
async function mutate($, change) {
  await loadConfig($)
  setConfig(normalizeConfig(change(cfg), cfg.timezone))
  await $.store.set('config', cfg)
  const plan = {
    note: 'Written by the Reset Planner plugin. Edit the schedule with /reset-planner, not here.',
    timezone: cfg.timezone,
    engine: cfg.engine,
    model: 'haiku',
    hash: planHash,
    tasks: desiredCloudTasks(cfg),
  }
  await $.fs.write((await baseDir($)) + '/schedule.json', JSON.stringify(plan, null, 2) + '\n')
  $.ui.invalidate('ui.render')
}

async function rememberLimits($, rateLimits) {
  if (!Array.isArray(rateLimits) || rateLimits.length === 0) return
  // A reading without a five_hour window: this account has no 5-hour limit,
  // as on verified Ultra accounts.
  five = { none: true }
  seven = null
  for (const r of rateLimits) {
    const value = { percentUsed: Number(r.percentUsed) || 0, resetsAt: r.resetsAt }
    if (r.kind === 'five_hour') five = value
    if (r.kind === 'seven_day') seven = value
  }
  await $.store.set('limits', { five, seven })
  $.ui.invalidate('ui.render')
}

// ---------------------------------------------------------------- engines

// Local: install or remove the launchd agent. Cloud: hand the plan to the
// sync skill, which also removes cloud tasks when the engine is local only.
async function syncNow($) {
  if (busy) return
  busy = true
  try {
    await mutate($, (c) => c)
    notice = cfg.engine === 'cloud' ? await removeLocal($) : await installLocal($)
    $.ui.invalidate('ui.render')
    $.prompt.submit({ text: '/reset-planner:sync', asUser: true }).catch(() => {
      notice = 'Could not start the sync. Run /reset-planner:sync yourself.'
      $.ui.invalidate('ui.render')
    })
  } finally {
    busy = false
  }
}

async function run($, argv) {
  try {
    return await $.process.run(argv, { timeoutMs: 10_000 })
  } catch {
    return { exitCode: -1, stdout: '', stderr: 'could not run ' + argv[0] }
  }
}

async function isMac($) {
  return (await run($, ['uname', '-s'])).stdout.trim() === 'Darwin'
}

async function plistPath($) {
  return ((await $.env.get('HOME')) || '.') + '/Library/LaunchAgents/' + LAUNCHD_LABEL + '.plist'
}

async function unloadAgent($) {
  const uid = (await run($, ['id', '-u'])).stdout.trim()
  if (uid) await run($, ['launchctl', 'bootout', 'gui/' + uid + '/' + LAUNCHD_LABEL])
  return uid
}

async function installLocal($) {
  if (!(await isMac($))) return 'The Mac engine needs macOS; only the cloud engine applies here.'
  const entries = localEntries(cfg)
  if (entries.length === 0) return removeLocal($)
  // The session's own PATH finds claude now, and is written into the script
  // because launchd starts jobs with a minimal PATH.
  const path = (await $.env.get('PATH')) || '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin'
  const claudeBin = (await run($, ['/bin/sh', '-c', 'command -v claude'])).stdout.trim()
  if (!claudeBin.startsWith('/')) return 'Mac engine not installed: the claude command was not found on your PATH.'
  const dir = await baseDir($)
  const plist = await plistPath($)
  await $.fs.write(dir + '/ping.sh', pingScript(claudeBin, dir, path))
  await $.fs.write(plist, launchdPlist(LAUNCHD_LABEL, dir + '/ping.sh', dir + '/ping.log', entries))
  const uid = await unloadAgent($)
  const r = await run($, ['launchctl', 'bootstrap', 'gui/' + uid, plist])
  if (r.exitCode !== 0) return 'Mac engine: launchctl refused the agent (' + r.stderr.trim().slice(0, 160) + ').'
  return 'Mac engine installed with ' + entries.length + ' weekly ping' + (entries.length === 1 ? '' : 's') + '.'
}

async function removeLocal($) {
  const plist = await plistPath($)
  if (!(await isMac($)) || !(await $.fs.exists(plist))) return ''
  await unloadAgent($)
  await $.fs.remove(plist)
  return 'Mac engine removed.'
}

// ---------------------------------------------------------------- text

function windowLine(now) {
  if (!five) return '5h window: no reading yet, it appears after your first message'
  if (five.none) return '5h window: none on this account, only weekly limits apply'
  const resets = five.resetsAt ? new Date(five.resetsAt) : null
  if (resets && resets <= now) return '5h window: reset at ' + clockTime(resets) + ', no window open'
  const pct = Math.round(five.percentUsed) + '% used'
  return resets ? '5h window: ' + pct + ' · resets ' + clockTime(resets) + ' (in ' + formatDuration(resets - now) + ')' : '5h window: ' + pct
}

function nextLine(now) {
  const next = nextFire(cfg, now)
  if (!next) return 'no pings scheduled'
  const day = next.toDateString() === now.toDateString() ? 'today' : next.toLocaleDateString('en-GB', { weekday: 'short' })
  return 'next ping ' + day + ' ' + clockTime(next)
}

function syncLine() {
  if (!isSynced()) return 'Changes not synced'
  const at = new Date(synced.syncedAt)
  return isNaN(at) ? 'Synced' : 'Synced ' + at.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

function windowRange(slot) {
  const start = sessionStartMinutes(slot)
  return 'window ' + formatTime(start) + ' to ' + formatTime(start + WINDOW_MINUTES)
}

function statusText(now) {
  const lines = [windowLine(now)]
  if (seven) lines.push('7 day limit: ' + Math.round(seven.percentUsed) + '% used')
  lines.push('Schedule (' + cfg.timezone + ', engine: ' + cfg.engine + '):')
  for (const s of cfg.slots) lines.push('  ' + (s.enabled ? '' : '(off) ') + describeDays(s.days) + ': ' + windowRange(s))
  lines.push(nextLine(now) + ' · ' + syncLine())
  if (notice) lines.push(notice)
  return lines.join('\n')
}

// ---------------------------------------------------------------- editing

const editSlot = ($, id, change) =>
  mutate($, (c) => ({ ...c, slots: c.slots.map((s) => (s.id === id ? { ...s, ...change } : s)) }))

const addSlot = ($) =>
  mutate($, (c) => {
    if (c.slots.length >= MAX_SLOTS) return c
    const last = c.slots[c.slots.length - 1]
    const time = last ? formatTime(parseTime(last.time) + WINDOW_MINUTES) : '11:00'
    return { ...c, slots: [...c.slots, { id: nextSlotId(c.slots), mode: 'reset', time, days: [1, 2, 3, 4, 5], enabled: true }] }
  })

// ---------------------------------------------------------------- hooks

export function register(on) {
  on('session.start', async ($, e, next) => {
    // Nothing to draw in -p runs, including the Mac engine's own ping.
    if (e.isInteractive === false) return next(e)
    await loadState($)
    try {
      await rememberLimits($, (await $.session.usage()).rateLimits)
    } catch {
      // No reading yet.
    }
    // Pick up edits from other sessions and a finished sync, and move the countdown.
    $.clock.every(TICK_MS, async () => {
      await loadConfig($)
      if (!isSynced()) await readSync($)
      $.ui.invalidate('ui.render')
    })
    try {
      await $.command.register({
        name: 'reset-planner',
        description: 'Choose when your 5-hour usage window resets',
        argumentHint: '[status|sync]',
        immediate: true,
      })
    } catch (err) {
      notice = 'Could not add /reset-planner: ' + err
    }
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await rememberLimits($, e.rateLimits)
    return next(e)
  })

  on('command.run', { command: 'reset-planner' }, async ($, e) => {
    if (!cfg) await loadState($)
    const arg = (e.args || '').trim().toLowerCase()
    if (arg === 'status') return { text: statusText(new Date()), isTextDisplayOnly: true }
    if (arg === 'sync') {
      await syncNow($)
      return { text: 'Syncing your schedule. ' + notice, isTextDisplayOnly: true }
    }
    await $.ui.open(PANE_SPEC)
    return {}
  })

  // One line above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!cfg || !cfg.showBand) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const now = new Date()
    const engine = cfg.engine === 'both' ? 'cloud+Mac' : cfg.engine === 'local' ? 'Mac' : 'cloud'
    return Box({
      flexDirection: 'row',
      columnGap: 1,
      children: [
        Button({ key: 'band-open', label: 'Reset Planner', plain: true, onPress: () => $.ui.open(PANE_SPEC) }),
        Text({
          dimColor: true,
          wrap: 'truncate-end',
          children: [windowLine(now).replace('5h window: ', '5h ') + ' · ' + nextLine(now) + ' (' + engine + ')'],
        }),
        ...(isSynced() ? [] : [Text({ color: 'warning', children: ['· not synced'] })]),
      ],
    })
  })

  // The editor.
  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE) return next(e)
    if (!cfg) await loadState($)
    const { Box, Text, Button, Select } = $.ui.resolve(e)
    const now = new Date()
    const warn = overlaps(cfg)

    const slotRow = (s) => {
      const fire = fireFor(s, cfg.offsetMinutes)
      const [hh, mm] = s.time.split(':')
      const minute = pad2(Math.min(55, Math.round(Number(mm) / 5) * 5))
      return Box({
        flexDirection: 'column',
        children: [
          Box({
            flexDirection: 'row',
            columnGap: 1,
            children: [
              Button({ key: 'on-' + s.id, label: s.enabled ? '[x]' : '[ ]', plain: true, onPress: () => editSlot($, s.id, { enabled: !s.enabled }) }),
              Select({ key: 'mode-' + s.id, options: MODES, value: s.mode, onSelect: (v) => editSlot($, s.id, { mode: v }) }),
              Select({ key: 'h-' + s.id, options: HOURS, value: hh, onSelect: (v) => editSlot($, s.id, { time: v + ':' + minute }) }),
              Text({ children: [':'] }),
              Select({ key: 'm-' + s.id, options: MINUTES, value: minute, onSelect: (v) => editSlot($, s.id, { time: hh + ':' + v }) }),
              ...WEEK.map((d) =>
                Button({
                  key: 'day-' + s.id + '-' + d,
                  label: DAY_LETTER[d],
                  plain: true,
                  dimColor: !s.days.includes(d),
                  onPress: () => editSlot($, s.id, { days: s.days.includes(d) ? s.days.filter((x) => x !== d) : uniqSorted([...s.days, d]) }),
                }),
              ),
              Button({ key: 'del-' + s.id, label: 'remove', plain: true, onPress: () => mutate($, (c) => ({ ...c, slots: c.slots.filter((x) => x.id !== s.id) })) }),
            ],
          }),
          Text({
            dimColor: true,
            children: [
              '    ' + windowRange(s) + ', ping ' + formatTime(fire.minute) +
                (s.days.length ? ' ' + describeDays(fire.days) : ' (pick at least one day)') +
                (warn.has(s.id) ? '  ! opens inside an earlier window, so it will not move the reset' : ''),
            ],
          }),
        ],
      })
    }

    return Box({
      flexDirection: 'column',
      rowGap: 1,
      children: [
        Box({
          flexDirection: 'column',
          children: [
            Text({ bold: true, children: [windowLine(now)] }),
            ...(seven ? [Text({ dimColor: true, children: ['7 day limit: ' + Math.round(seven.percentUsed) + '% used'] })] : []),
          ],
        }),
        Box({
          flexDirection: 'column',
          children: [
            Text({ bold: true, children: ['Schedule (' + cfg.timezone + ')'] }),
            Text({ dimColor: true, children: ['"Reset at" picks when the window ends, "Start at" when it opens. Windows last 5 hours.'] }),
            ...cfg.slots.map(slotRow),
            ...(cfg.slots.length < MAX_SLOTS ? [Button({ key: 'add', label: '+ Add time', plain: true, onPress: () => addSlot($) })] : []),
          ],
        }),
        Box({
          flexDirection: 'row',
          columnGap: 1,
          children: [
            Text({ children: ['Engine'] }),
            Select({ key: 'engine', options: ENGINES, value: cfg.engine, onSelect: (v) => mutate($, (c) => ({ ...c, engine: v })) }),
          ],
        }),
        Box({
          flexDirection: 'row',
          columnGap: 2,
          children: [
            Button({ key: 'sync', label: 'Sync now', variant: 'primary', onPress: () => syncNow($) }),
            Button({ key: 'band', label: cfg.showBand ? 'Hide band' : 'Show band', plain: true, onPress: () => mutate($, (c) => ({ ...c, showBand: !c.showBand })) }),
            Text({ dimColor: true, children: [syncLine() + ' · ' + nextLine(now)] }),
          ],
        }),
        ...(notice ? [Text({ dimColor: true, children: [notice] })] : []),
      ],
    })
  })
}
