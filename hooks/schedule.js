// Pure scheduling logic for Reset Planner. No mods API calls here, so the
// functions can be tested directly and reused by the hooks module.

// Length of a Claude usage window, in minutes.
export const WINDOW_MINUTES = 5 * 60

// Cron day numbers (0 = Sunday) in the order the editor shows them.
export const WEEK = [1, 2, 3, 4, 5, 6, 0]
export const DAY_SHORT = { 0: 'Sun', 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat' }
export const DAY_LETTER = { 0: 'S', 1: 'M', 2: 'T', 3: 'W', 4: 'T', 5: 'F', 6: 'S' }

export const TASK_PREFIX = 'reset-planner'
export const MAX_SLOTS = 20

// Keep slot ids short, safe as element keys, and unique.
function uniqueId(id, i, seen) {
  let out = typeof id === 'string' && /^[A-Za-z0-9_-]{1,16}$/.test(id) ? id : 's' + (i + 1)
  while (seen.has(out)) out += 'x'
  seen.add(out)
  return out
}
export const PING_PROMPT =
  'This is an automatic Reset Planner ping that opens a new usage window. ' +
  'Reply with only the word OK. Do not use any tools or read any files.'

// An IANA zone name such as Europe/Rome. Anything else is refused, because the
// zone is written into cron lines and read by the sync skill.
const TZ_RE = /^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+){0,2}$/
export function safeTimezone(tz) {
  return typeof tz === 'string' && tz.length <= 64 && TZ_RE.test(tz) ? tz : ''
}

export function defaultConfig(timezone) {
  return {
    version: 1,
    timezone: safeTimezone(timezone) || 'UTC',
    engine: 'cloud',
    offsetMinutes: 2,
    showBand: true,
    slots: [{ id: 's1', mode: 'reset', time: '11:00', days: [1, 2, 3, 4, 5], enabled: true }],
  }
}

export function uniqSorted(values) {
  return [...new Set(values)].sort((a, b) => a - b)
}

export function pad2(n) {
  return String(n).padStart(2, '0')
}

// "HH:MM" -> minutes after midnight, or null when malformed.
export function parseTime(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

export function formatTime(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440
  return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60)
}

// Normalise a stored config so the rest of the code can trust its shape.
export function normalizeConfig(raw, timezone) {
  const base = defaultConfig(timezone)
  if (!raw || typeof raw !== 'object') return base
  const engine = ['cloud', 'local', 'both'].includes(raw.engine) ? raw.engine : base.engine
  const offset = Number.isInteger(raw.offsetMinutes) && raw.offsetMinutes >= 0 && raw.offsetMinutes <= 30
    ? raw.offsetMinutes
    : base.offsetMinutes
  const seen = new Set()
  const slots = Array.isArray(raw.slots)
    ? raw.slots
        .filter((s) => s && parseTime(s.time) !== null)
        .slice(0, MAX_SLOTS)
        .map((s, i) => ({
          id: uniqueId(s.id, i, seen),
          mode: s.mode === 'start' ? 'start' : 'reset',
          time: formatTime(parseTime(s.time)),
          days: uniqSorted((Array.isArray(s.days) ? s.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
          enabled: s.enabled !== false,
        }))
    : base.slots
  return {
    version: 1,
    timezone: safeTimezone(raw.timezone) || base.timezone,
    engine,
    offsetMinutes: offset,
    showBand: raw.showBand !== false,
    slots,
  }
}

// The minute of day the window should open for a slot, before the offset.
export function sessionStartMinutes(slot) {
  const t = parseTime(slot.time)
  return slot.mode === 'reset' ? t - WINDOW_MINUTES : t
}

// When the ping fires for a slot: minute of day and the days it fires on.
// A reset early in the morning moves the ping to the previous evening, so the
// days shift back by one.
export function fireFor(slot, offsetMinutes) {
  const raw = sessionStartMinutes(slot) + (offsetMinutes || 0)
  const dayShift = Math.floor(raw / 1440)
  const minute = ((raw % 1440) + 1440) % 1440
  const days = slot.days.map((d) => (((d + dayShift) % 7) + 7) % 7)
  return { minute, days: uniqSorted(days) }
}

// Group the enabled slots by fire time, merging their days. One group becomes
// one cloud scheduled task or one set of launchd entries.
export function fireGroups(config) {
  const byMinute = new Map()
  for (const slot of config.slots) {
    if (!slot.enabled || slot.days.length === 0) continue
    const { minute, days } = fireFor(slot, config.offsetMinutes)
    const set = byMinute.get(minute) || new Set()
    days.forEach((d) => set.add(d))
    byMinute.set(minute, set)
  }
  return [...byMinute.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([minute, set]) => ({ minute, days: uniqSorted(set) }))
}

export function cronDays(days) {
  const key = uniqSorted(days).join(',')
  if (key === '0,1,2,3,4,5,6') return '*'
  if (key === '1,2,3,4,5') return '1-5'
  return key
}

export function describeDays(days) {
  const sorted = uniqSorted(days)
  const key = sorted.join(',')
  if (sorted.length === 7) return 'every day'
  if (key === '1,2,3,4,5') return 'Mon-Fri'
  if (key === '0,6') return 'Sat-Sun'
  return WEEK.filter((d) => sorted.includes(d)).map((d) => DAY_SHORT[d]).join(' ')
}

export function cronFor(group, timezone) {
  const h = Math.floor(group.minute / 60)
  const m = group.minute % 60
  const prefix = timezone && timezone !== 'UTC' ? 'CRON_TZ=' + timezone + ' ' : ''
  return prefix + m + ' ' + h + ' * * ' + cronDays(group.days)
}

export function taskName(group) {
  return TASK_PREFIX + ' ' + formatTime(group.minute) + ' ' + describeDays(group.days)
}

// What the cloud should hold after a sync.
export function desiredCloudTasks(config) {
  if (config.engine === 'local') return []
  return fireGroups(config).map((g) => ({
    name: taskName(g),
    cron: cronFor(g, config.timezone),
    prompt: PING_PROMPT,
  }))
}

// A small stable hash, used to tell whether the cloud is in step with the editor.
export function hashText(text) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export function scheduleHash(config) {
  return hashText(JSON.stringify({ engine: config.engine, tasks: desiredCloudTasks(config), local: localEntries(config) }))
}

// launchd StartCalendarInterval entries for the local engine.
export function localEntries(config) {
  if (config.engine === 'cloud') return []
  const out = []
  for (const g of fireGroups(config)) {
    for (const d of g.days) out.push({ Weekday: d, Hour: Math.floor(g.minute / 60), Minute: g.minute % 60 })
  }
  return out
}

export function launchdPlist(label, scriptPath, logPath, entries) {
  const dict = (e) =>
    '    <dict><key>Weekday</key><integer>' + e.Weekday + '</integer><key>Hour</key><integer>' + e.Hour +
    '</integer><key>Minute</key><integer>' + e.Minute + '</integer></dict>'
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>Label</key><string>' + label + '</string>',
    '  <key>ProgramArguments</key>',
    '  <array><string>/bin/sh</string><string>' + xmlEscape(scriptPath) + '</string></array>',
    '  <key>StartCalendarInterval</key>',
    '  <array>',
    ...entries.map(dict),
    '  </array>',
    '  <key>StandardOutPath</key><string>' + xmlEscape(logPath) + '</string>',
    '  <key>StandardErrorPath</key><string>' + xmlEscape(logPath) + '</string>',
    '</dict>',
    '</plist>',
    '',
  ].join('\n')
}

export function pingScript(claudeBin, workDir, path) {
  const q = (s) => "'" + String(s).replace(/[\0\r\n]/g, '').replace(/'/g, "'\\''") + "'"
  const lines = [
    '#!/bin/sh',
    '# Reset Planner local engine: opens a new Claude usage window with one tiny Haiku message.',
  ]
  // Only absolute PATH entries: a relative one would resolve inside workDir.
  const safePath = String(path || '').split(':').filter((p) => p.startsWith('/')).join(':')
  if (safePath) lines.push('PATH=' + q(safePath) + '; export PATH')
  return lines.concat([
    'cd ' + q(workDir) + ' || exit 1',
    'echo "[$(date)] ping"',
    // No tools, no MCP servers, nothing saved: the ping can only answer in text.
    q(claudeBin) + " -p --model haiku --max-turns 1 --tools '' --strict-mcp-config --no-session-persistence " + q(PING_PROMPT),
    '',
  ]).join('\n')
}

function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Next ping after `now` (a Date), computed in the machine's local time.
// Returns a Date or null when nothing is scheduled.
export function nextFire(config, now) {
  const groups = fireGroups(config)
  if (groups.length === 0) return null
  for (let add = 0; add <= 7; add++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add)
    const candidates = groups
      .filter((g) => g.days.includes(day.getDay()))
      .map((g) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(g.minute / 60), g.minute % 60))
      .filter((d) => d > now)
      .sort((a, b) => a - b)
    if (candidates.length) return candidates[0]
  }
  return null
}

// Slots whose window opens while an earlier one is still open. Their ping
// would not move the reset. Compared on a whole week, so a window that runs
// past midnight is caught too.
export function overlaps(config) {
  const WEEK_MINUTES = 7 * 1440
  const starts = []
  for (const s of config.slots) {
    if (!s.enabled) continue
    for (const d of s.days) starts.push({ id: s.id, t: (d * 1440 + sessionStartMinutes(s) + WEEK_MINUTES) % WEEK_MINUTES })
  }
  const warn = new Set()
  for (const a of starts) {
    for (const b of starts) {
      const gap = (b.t - a.t + WEEK_MINUTES) % WEEK_MINUTES
      if (a.id !== b.id && gap > 0 && gap < WINDOW_MINUTES) warn.add(b.id)
    }
  }
  return warn
}

export function formatDuration(ms) {
  if (ms <= 0) return 'now'
  const total = Math.round(ms / 60000)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h >= 24) return Math.floor(h / 24) + 'd ' + (h % 24) + 'h'
  return h > 0 ? h + 'h ' + pad2(m) + 'm' : m + 'm'
}

export function clockTime(date) {
  return pad2(date.getHours()) + ':' + pad2(date.getMinutes())
}

export function nextSlotId(slots) {
  let n = slots.length + 1
  const ids = new Set(slots.map((s) => s.id))
  while (ids.has('s' + n)) n++
  return 's' + n
}
