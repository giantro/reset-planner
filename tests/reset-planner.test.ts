import { expect, test, mock } from 'claude-code/testing'
// Mod tests: run with `claude plugin test`. Logic tests: `node --test tests/schedule.node.test.mjs`.

const PANE = {
  plugin: 'reset-planner',
  component: 'Pane',
  requestId: 'reset-planner',
  viewport: { columns: 120, rows: 40 },
  props: {
    title: 'Reset Planner',
    isFocused: true,
    bodyColumns: 100,
    placement: 'inline',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

test('the pane edits the schedule and writes the plan file', async ($, on) => {
  const saved = new Map<string, unknown>()
  const files = new Map<string, string>()
  on('store.get', ($, e) => ({ value: saved.get(e.key) }))
  on('store.set', ($, e) => {
    saved.set(e.key, e.value)
    return { value: undefined }
  })
  mock.env(on, { HOME: '/home/test' })
  on('fs.exists', ($, e) => ({ value: files.has(e.path) }))
  on('fs.read', ($, e) => ({ value: files.get(e.path) ?? '' }))
  on('fs.write', ($, e) => {
    files.set(e.path, String(e.data))
    return { value: undefined }
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ key: 'sync' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /not synced/i })).toBeDefined()
    await ui.unmount()
  }

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  // Default slot s1 is reset at 11:00 on weekdays; move it to 10:00 and add Saturday
  await ui.select({ key: 'h-s1', value: '10' })
  await ui.press({ key: 'day-s1-6' })
  const plan = JSON.parse([...files.entries()].find(([p]) => p.endsWith('/reset-planner/schedule.json'))![1])
  expect(plan.tasks[0].cron).toMatch(/ 2 5 \* \* 1,2,3,4,5,6$/)
  await ui.unmount()
})

test('/reset-planner status prints the schedule', async ($, on) => {
  mock.store(on, {})
  mock.env(on, { HOME: '/home/test' })
  on('fs.exists', () => ({ value: false }))
  const answer = await $.command.run({ command: 'reset-planner', args: 'status' })
  expect(answer.text).toContain('Schedule (')
  expect(answer.text).toContain('window 06:00 to 11:00')
})
