// Checks the three skills: their front matter, the safety rules every one of
// them states, and that the worked examples in /reset-planner:set follow the
// rule it gives (ping = reset minus 4h58m, previous day before 04:58).
// Run: node --test tests/skills.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (name) => readFileSync(new URL(`../skills/${name}/SKILL.md`, import.meta.url), 'utf8')
const skills = Object.fromEntries(['set', 'status', 'stop'].map((n) => [n, read(n)]))
const PROMPT = 'This is an automatic Reset Planner ping that opens a new usage window. Reply with only the word OK. Do not use any tools or read any files.'

function frontMatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/)
  assert.ok(m, 'front matter')
  return Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]))
}

// Reference rule, in minutes of the day.
function ping(reset) {
  const m = reset - 298
  return m >= 0 ? { minute: m, dayShift: 0 } : { minute: m + 1440, dayShift: -1 }
}
const hm = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
const fmt = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')

test('every skill has a name, a description and the ownership rule', () => {
  for (const [name, text] of Object.entries(skills)) {
    const fm = frontMatter(text)
    assert.equal(fm.name, name)
    assert.ok(fm.description.length > 40 && fm.description.length < 400, name + ' description length')
    assert.match(text, /name starts with `reset-planner `/, name + ' ownership rule')
    assert.match(text, /[Nn]ever run a task|never change, run or delete/, name + ' no-run rule')
  }
})

test('every final reply tells the user what to do next', () => {
  assert.match(skills.set, /To change it, type \/reset-planner:set\. To turn it off, type \/reset-planner:stop\./)
  assert.match(skills.status, /To change it, type \/reset-planner:set\./)
  assert.match(skills.stop, /To turn it back on, type \/reset-planner:set\./)
  for (const text of Object.values(skills)) assert.match(text, /\/login/)
})

test('set reads bare hours as working hours', () => {
  assert.match(skills.set, /7 to 11 is morning, 12 is noon, 1 to 6 is afternoon \(13:00 to 18:00\)/)
  assert.match(skills.set, /Choose Allow/)
})

test('set uses the one fixed prompt and a safe time zone pattern', () => {
  assert.ok(skills.set.includes('`' + PROMPT + '`'))
  const tz = new RegExp(skills.set.match(/must match `([^`]+)`/)[1])
  for (const ok of ['Europe/Rome', 'America/Argentina/Buenos_Aires', 'Etc/GMT+5', 'UTC']) assert.ok(tz.test(ok), ok)
  for (const bad of ['Europe/Rome 0 0 * * *', 'X; rm -rf ~', '../etc', '']) assert.ok(!tz.test(bad), bad)
})

test('worked examples in set follow the rule', () => {
  assert.equal(fmt(ping(hm('11:00')).minute), '06:02')
  assert.equal(fmt(ping(hm('16:30')).minute), '11:32')
  const early = ping(hm('03:00'))
  assert.deepEqual([fmt(early.minute), early.dayShift], ['22:02', -1])
  assert.match(skills.set, /reset 11:00 gives ping 06:02/)
  assert.match(skills.set, /reset 16:30 gives 11:32/)
  assert.match(skills.set, /reset 03:00 on weekdays gives ping 22:02 Sunday to Thursday/)
  assert.match(skills.set, /CRON_TZ=Europe\/Rome 2 6 \* \* 1-5/)
})

test('status reverses the rule', () => {
  for (const r of ['11:00', '16:30', '03:00', '00:00', '04:58', '23:59']) {
    const p = ping(hm(r))
    assert.equal(fmt((p.minute + 298) % 1440), r)
  }
  assert.match(skills.status, /plus 4 hours 58 minutes/)
})

test('resets 5 hours apart do not overlap', () => {
  // The first window ends at reset + 2 min; the next ping must not come earlier.
  const r1 = hm('11:00'), r2 = r1 + 300
  assert.ok(ping(r2).minute >= r1 + 2)
})
