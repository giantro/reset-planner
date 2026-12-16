// Plain Node tests for the scheduling logic: node --test tests/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  desiredCloudTasks, fireGroups, safeTimezone, localEntries, nextFire, normalizeConfig, overlaps, scheduleHash, launchdPlist, pingScript,
} from '../hooks/schedule.js'

const config = (slots, engine = 'cloud') =>
  normalizeConfig({ timezone: 'Europe/Rome', engine, offsetMinutes: 2, slots }, 'UTC')

test('reset time opens the window five hours earlier, two minutes past', () => {
  const t = desiredCloudTasks(config([{ id: 'a', mode: 'reset', time: '11:00', days: [1, 2, 3, 4, 5] }]))
  assert.equal(t.length, 1)
  assert.equal(t[0].name, 'reset-planner 06:02 Mon-Fri')
  assert.equal(t[0].cron, 'CRON_TZ=Europe/Rome 2 6 * * 1-5')
})

test('start time fires at that time', () => {
  assert.equal(desiredCloudTasks(config([{ id: 'a', mode: 'start', time: '08:30', days: [6, 0] }]))[0].cron,
    'CRON_TZ=Europe/Rome 32 8 * * 0,6')
})

test('early reset moves the ping to the evening before', () => {
  assert.deepEqual(fireGroups(config([{ id: 'a', mode: 'reset', time: '03:00', days: [1] }])), [{ minute: 1322, days: [0] }])
})

test('slots with the same ping time share one task', () => {
  const c = config([
    { id: 'a', mode: 'reset', time: '11:00', days: [1, 2, 3, 4, 5] },
    { id: 'b', mode: 'start', time: '06:00', days: [6, 0] },
  ])
  assert.deepEqual(desiredCloudTasks(c).map((t) => t.cron), ['CRON_TZ=Europe/Rome 2 6 * * *'])
})

test('overlapping window is flagged', () => {
  const c = config([{ id: 'a', mode: 'reset', time: '11:00', days: [1] }, { id: 'b', mode: 'reset', time: '13:00', days: [1] }])
  assert.deepEqual([...overlaps(c)], ['b'])
})

test('local engine: no cloud tasks, one launchd entry per day', () => {
  const c = config([{ id: 'a', mode: 'reset', time: '11:00', days: [1, 2, 3, 4, 5] }], 'local')
  assert.deepEqual(desiredCloudTasks(c), [])
  assert.equal(localEntries(c).length, 5)
  const plist = launchdPlist('dev.reset-planner.ping', '/x/ping.sh', '/x/ping.log', localEntries(c))
  assert.match(plist, /<key>Weekday<\/key><integer>1<\/integer><key>Hour<\/key><integer>6<\/integer><key>Minute<\/key><integer>2<\/integer>/)
  assert.match(pingScript("/usr/local/bin/claude", "/Users/me/.claude/reset-planner", "/usr/bin:/bin"), /--model haiku --max-turns 1/)
})

test('next ping found in local time', () => {
  const next = nextFire(config([{ id: 'a', mode: 'reset', time: '11:00', days: [1, 2, 3, 4, 5] }]), new Date(2026, 11, 16, 9, 0))
  assert.deepEqual([next.getDate(), next.getHours(), next.getMinutes()], [17, 6, 2])
})

test('changed schedule changes the hash', () => {
  assert.notEqual(scheduleHash(config([{ id: 'a', mode: 'reset', time: '11:00', days: [1] }])),
    scheduleHash(config([{ id: 'a', mode: 'reset', time: '12:00', days: [1] }])))
})

test('malformed stored config falls back safely', () => {
  const c = normalizeConfig({ engine: 'x', slots: [{ time: '99:00' }, { time: '7:05', days: [9, 1] }] }, 'UTC')
  assert.equal(c.engine, 'cloud')
  assert.equal(c.slots.length, 1)
  assert.equal(c.slots[0].time, '07:05')
  assert.deepEqual(c.slots[0].days, [1])
})

test('ping script quotes hostile paths without running them', async () => {
  const { execFileSync } = await import('node:child_process')
  const { mkdtempSync, writeFileSync, existsSync } = await import('node:fs')
  const { join } = await import('node:path')
  const tmp = mkdtempSync('/tmp/rp-')
  const marker = join(tmp, 'pwned')  // relative touch runs in tmp because the script cds there
  const fake = join(tmp, "cl'aude;$(touch pwned)")
  writeFileSync(fake, '#!/bin/sh\necho "ARGS:$*"\necho "PATH:$PATH"\n', { mode: 0o755 })
  const script = pingScript(fake, tmp, "/opt/bin:/usr/bin:/bin';touch " + marker + ";'\n")
  const out = execFileSync('/bin/sh', ['-c', script]).toString()
  assert.ok(!existsSync(marker), 'injected command ran')
  assert.match(out, /ARGS:-p --model haiku --max-turns 1 /)
  assert.match(out, /PATH:\/opt\/bin:\/usr\/bin:\/bin';touch /)
})

test('hostile timezone and relative PATH entries are refused', () => {
  assert.equal(safeTimezone('Europe/Rome'), 'Europe/Rome')
  assert.equal(safeTimezone('America/Argentina/Buenos_Aires'), 'America/Argentina/Buenos_Aires')
  assert.equal(safeTimezone('Etc/GMT+5'), 'Etc/GMT+5')
  for (const bad of ['UTC * * * * rm -rf ~', 'Europe/Rome\n0 0', '../etc', '', 42]) assert.equal(safeTimezone(bad), '')
  const c = normalizeConfig({ timezone: 'X; rm -rf ~', slots: [{ id: 'a', mode: 'reset', time: '11:00', days: [1] }] }, 'Europe/Rome')
  assert.equal(c.timezone, 'Europe/Rome')
  assert.ok(desiredCloudTasks(c).every((t) => /^CRON_TZ=Europe\/Rome \d+ \d+ \* \* [\d,*-]+$/.test(t.cron)))
  const script = pingScript('/usr/local/bin/claude', '/tmp/x', '.:bin:/usr/bin::/bin')
  assert.match(script, /^PATH='\/usr\/bin:\/bin'; export PATH$/m)
  assert.match(script, /--tools '' --strict-mcp-config --no-session-persistence/)
})
