// Reset Planner: choose when your Claude usage window resets, and let a tiny
// scheduled Haiku message open the window at the right moment.
//
// This module draws the band above the prompt and the /reset-planner pane, keeps
// the schedule, installs the optional local engine on macOS, and hands cloud
// syncing to the reset-planner:sync skill.

import {
  DAY_LETTER,
  WEEK,
  clockTime,
  defaultConfig,
  desiredCloudTasks,
  describeDays,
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
} from './schedule.js'

const PANE = 'reset-planner'
const LAUNCHD_LABEL = 'dev.reset-planner.ping'

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: pad2(h), label: pad2(h) }))
const MINUTES = Array.from({ length: 12 }, (_, i) => ({ value: pad2(i * 5), label: pad2(i * 5) }))
const MODES = [
  { value: 'reset', label: 'Reset at' },
  { value: 'start', label: 'Start at' },
]
const ENGINES = [
  { value: 'cloud', label: 'Cloud (works with the computer off)' },
  { value: 'local', label: 'This Mac only (needs it awake)' },
  { value: 'both', label: 'Cloud and this Mac' },
]

// Module state. The schedule itself lives in $.store and a JSON file the sync
// skill reads; these are working copies.
let cfg = null
let five = null // { percentUsed, resetsAt, seenAt }
let seven = null
let sync = null // contents of sync-state.json
let notice = ''
let platform = ''

// ---------------------------------------------------------------- storage

async function baseDir($) {
  const configDir = await $.env.get('CLAUDE_CONFIG_DIR')
  if (configDir) return configDir + '/reset-planner'
  const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || '.'
  return home + '/.claude/reset-planner'
}

function localTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

async function loadState($) {
  const tz = localTimezone()
  cfg = normalizeConfig((await $.store.get('config')) ?? defaultConfig(tz), tz)
  const limits = (await $.store.get('limits')) ?? {}
  five = limits.five ?? null
  seven = limits.seven ?? null
  await readSync($)
}

async function readSync($) {
  const path = (await baseDir($)) + '/sync-state.json'
  try {
    if (await $.fs.exists(path)) sync = JSON.parse(await $.fs.read(path))
  } catch {
    sync = null
  }
}

// Save the editor's schedule and the file the sync skill reads.
async function saveConfig($) {
  await $.store.set('config', cfg)
  const dir = await baseDir($)
  const plan = {
    note: 'Written by the Reset Planner plugin. Edit the schedule with /reset-planner, not here.',
    timezone: cfg.timezone,
    engine: cfg.engine,
    model: 'haiku',
    hash: scheduleHash(cfg),
    tasks: desiredCloudTasks(cfg),
    writtenAt: new Date().toISOString(),
  }
  await $.fs.write(dir + '/schedule.json', JSON.stringify(plan, null, 2) + '\n')
  $.ui.invalidate('ui.render')
}

async function rememberLimits($, rateLimits) {
  if (!Array.isArray(rateLimits) || rateLimits.length === 0) return
  const now = Date.now()
  // A reading with no five_hour window means this account has no 5-hour
  // limit, as on verified Ultra accounts.
  if (!rateLimits.some((r) => r.kind === 'five_hour')) five = { none: true, seenAt: now }
  for (const r of rateLimits) {
    if (r.kind === 'five_hour') five = { percentUsed: r.percentUsed, resetsAt: r.resetsAt, seenAt: now }
    if (r.kind === 'seven_day') seven = { percentUsed: r.percentUsed, resetsAt: r.resetsAt, seenAt: now }
  }
  await $.store.set('limits', { five, seven })
  $.ui.invalidate('ui.render')
}

// ---------------------------------------------------------------- engines

// Cloud: hand the plan to the sync skill, which uses Claude Code's own
// scheduled tasks. Local: install or remove a launchd agent on macOS.
async function syncNow($) {
  await saveConfig($)
  const parts = []
  if (cfg.engine === 'local' || cfg.engine === 'both') {
    parts.push(await installLocal($))
  } else {
    parts.push(await removeLocal($))
  }
  notice = parts.filter(Boolean).join(' ')
  $.ui.invalidate('ui.render')
  // The skill also removes cloud tasks when the engine is local-only.
  $.prompt.submit({ text: '/reset-planner:sync', asUser: true })
}

async function detectPlatform($) {
  if (platform) return platform
  try {
    const r = await $.process.run(['uname', '-s'], { timeoutMs: 5000 })
    platform = r.stdout.trim()
  } catch {
    platform = 'unknown'
  }
  return platform
}

async function launchdPaths($) {
  const home = (await $.env.get('HOME')) || '.'
  return {
    plist: home + '/Library/LaunchAgents/' + LAUNCHD_LABEL + '.plist',
  }
}

async function installLocal($) {
  if ((await detectPlatform($)) !== 'Darwin') return 'The local engine needs macOS, so only the cloud engine applies here.'
  const entries = localEntries(cfg)
  if (entries.length === 0) return removeLocal($)
  let claudeBin = ''
  try {
    const r = await $.process.run(['/bin/sh', '-lc', 'command -v claude'], { timeoutMs: 10000 })
    claudeBin = r.stdout.trim()
  } catch {
    claudeBin = ''
  }
  if (!claudeBin) return 'Local engine not installed: the claude command was not found on your PATH.'
  const dir = await baseDir($)
  const paths = await launchdPaths($)
  await $.fs.write(dir + '/ping.sh', pingScript(claudeBin, dir))
  await $.fs.write(paths.plist, launchdPlist(LAUNCHD_LABEL, dir + '/ping.sh', dir + '/ping.log', entries))
  const uid = (await $.process.run(['id', '-u'], { timeoutMs: 5000 })).stdout.trim()
  try {
    await $.process.run(['launchctl', 'bootout', 'gui/' + uid + '/' + LAUNCHD_LABEL], { timeoutMs: 10000 })
  } catch {
    // Not loaded yet.
  }
  const r = await $.process.run(['launchctl', 'bootstrap', 'gui/' + uid, paths.plist], { timeoutMs: 10000 })
  if (r.exitCode !== 0) return 'Local engine: launchctl refused the agent (' + r.stderr.trim() + ').'
  return 'Local engine installed with ' + entries.length + ' weekly ping' + (entries.length === 1 ? '' : 's') + '.'
}

async function removeLocal($) {
  if ((await detectPlatform($)) !== 'Darwin') return ''
  const paths = await launchdPaths($)
  if (!(await $.fs.exists(paths.plist))) return ''
  try {
    const uid = (await $.process.run(['id', '-u'], { timeoutMs: 5000 })).stdout.trim()
    await $.process.run(['launchctl', 'bootout', 'gui/' + uid + '/' + LAUNCHD_LABEL], { timeoutMs: 10000 })
  } catch {
    // Already unloaded.
  }
  await $.fs.remove(paths.plist)
  return 'Local engine removed.'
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
  if (!next) return 'No pings scheduled'
  const day = next.toDateString() === now.toDateString() ? 'today' : next.toLocaleDateString('en-GB', { weekday: 'short' })
  return 'next ping ' + day + ' ' + clockTime(next)
}

function syncLine() {
  if (!sync || sync.hash !== scheduleHash(cfg)) return 'Changes not synced'
  return 'Synced ' + new Date(sync.syncedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

function statusText(now) {
  const lines = [windowLine(now)]
  if (seven) lines.push('7 day limit: ' + Math.round(seven.percentUsed) + '% used')
  lines.push('Schedule (' + cfg.timezone + ', engine: ' + cfg.engine + '):')
  for (const s of cfg.slots) {
    const start = formatTime(sessionStartMinutes(s))
    const end = formatTime(sessionStartMinutes(s) + 300)
    lines.push(
      '  ' + (s.enabled ? '' : '(off) ') + describeDays(s.days) + ': window ' + start + ' to ' + end,
    )
  }
  lines.push(nextLine(now) + ' · ' + syncLine())
  return lines.join('\n')
}

// ---------------------------------------------------------------- editing

async function editSlot($, id, change) {
  cfg = { ...cfg, slots: cfg.slots.map((s) => (s.id === id ? { ...s, ...change } : s)) }
  await saveConfig($)
}

async function addSlot($) {
  const last = cfg.slots[cfg.slots.length - 1]
  const time = last ? formatTime(parseTime(last.time) + 300) : '11:00'
  cfg = { ...cfg, slots: [...cfg.slots, { id: nextSlotId(cfg.slots), mode: 'reset', time, days: [1, 2, 3, 4, 5], enabled: true }] }
  await saveConfig($)
}

async function removeSlot($, id) {
  cfg = { ...cfg, slots: cfg.slots.filter((s) => s.id !== id) }
  await saveConfig($)
}

async function setEngine($, engine) {
  cfg = { ...cfg, engine }
  await saveConfig($)
}

async function toggleBand($) {
  cfg = { ...cfg, showBand: !cfg.showBand }
  await saveConfig($)
}

// ---------------------------------------------------------------- hooks

export function register(on) {
  on('session.start', async ($, e, next) => {
    await loadState($)
    try {
      const u = await $.session.usage()
      await rememberLimits($, u.rateLimits)
    } catch {
      // No reading yet.
    }
    // Keep the countdown and the sync status current.
    $.clock.every(30_000, async () => {
      await readSync($)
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
    await $.ui.open({ id: PANE, title: 'Reset Planner', focus: true, closeOnEscape: true })
    return {}
  })

  // One line above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!cfg || !cfg.showBand) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const now = new Date()
    const unsynced = !sync || sync.hash !== scheduleHash(cfg)
    const cloud = cfg.engine === 'local' ? 'Mac' : cfg.engine === 'both' ? 'cloud+Mac' : 'cloud'
    return Box({
      flexDirection: 'row',
      columnGap: 1,
      children: [
        Button({
          key: 'band-open',
          label: 'Reset Planner',
          plain: true,
          onPress: async () => {
            await $.ui.open({ id: PANE, title: 'Reset Planner', focus: true, closeOnEscape: true })
          },
        }),
        Text({ dimColor: true, wrap: 'truncate-end', children: [windowLine(now).replace('5h window: ', '5h ') + ' · ' + nextLine(now) + ' (' + cloud + ')'] }),
        ...(unsynced ? [Text({ color: 'warning', children: ['· not synced'] })] : []),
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
      const start = sessionStartMinutes(s)
      const fire = fireFor(s, cfg.offsetMinutes)
      const [hh, mm] = s.time.split(':')
      const minuteValue = pad2(Math.round(Number(mm) / 5) * 5 % 60)
      return Box({
        flexDirection: 'column',
        children: [
          Box({
            flexDirection: 'row',
            columnGap: 1,
            children: [
              Button({
                key: 'on-' + s.id,
                label: s.enabled ? '[x]' : '[ ]',
                plain: true,
                onPress: () => editSlot($, s.id, { enabled: !s.enabled }),
              }),
              Select({ key: 'mode-' + s.id, options: MODES, value: s.mode, onSelect: (v) => editSlot($, s.id, { mode: v }) }),
              Select({ key: 'h-' + s.id, options: HOURS, value: hh, onSelect: (v) => editSlot($, s.id, { time: v + ':' + minuteValue }) }),
              Text({ children: [':'] }),
              Select({ key: 'm-' + s.id, options: MINUTES, value: minuteValue, onSelect: (v) => editSlot($, s.id, { time: hh + ':' + v }) }),
              ...WEEK.map((d) =>
                Button({
                  key: 'day-' + s.id + '-' + d,
                  label: DAY_LETTER[d],
                  plain: true,
                  dimColor: !s.days.includes(d),
                  onPress: () =>
                    editSlot($, s.id, { days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d].sort() }),
                }),
              ),
              Button({ key: 'del-' + s.id, label: 'remove', plain: true, onPress: () => removeSlot($, s.id) }),
            ],
          }),
          Text({
            dimColor: true,
            children: [
              '    window ' + formatTime(start) + ' to ' + formatTime(start + 300) + ', ping ' + formatTime(fire.minute) +
                (s.days.length ? ' ' + describeDays(fire.days) : ' (pick at least one day)') +
                (warn.has(s.id) ? '  ! starts inside an earlier window, so it will not move the reset' : ''),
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
            Text({ dimColor: true, children: ['"Reset at" picks when the window ends; "Start at" picks when it opens. Windows last 5 hours.'] }),
            ...cfg.slots.map(slotRow),
            Button({ key: 'add', label: '+ Add time', plain: true, onPress: () => addSlot($) }),
          ],
        }),
        Box({
          flexDirection: 'row',
          columnGap: 1,
          children: [
            Text({ children: ['Engine'] }),
            Select({ key: 'engine', options: ENGINES, value: cfg.engine, onSelect: (v) => setEngine($, v) }),
          ],
        }),
        Box({
          flexDirection: 'row',
          columnGap: 2,
          children: [
            Button({ key: 'sync', label: 'Sync now', variant: 'primary', onPress: () => syncNow($) }),
            Button({ key: 'band', label: cfg.showBand ? 'Hide band' : 'Show band', plain: true, onPress: () => toggleBand($) }),
            Text({ dimColor: true, children: [syncLine() + ' · ' + nextLine(now)] }),
          ],
        }),
        ...(notice ? [Text({ dimColor: true, children: [notice] })] : []),
      ],
    })
  })
}
