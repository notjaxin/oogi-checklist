import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Goal, Item } from '../types'

const PANE = 'checklist'
const TITLE = 'Checklist'

const seed: [string, string, string?][] = [
  ['Today', 'Tobias birthday', '2026-12-07'],
  ['Today', 'Lindt Dubai bar for white elephant at 12', '2026-12-07'],
  ['Today', 'Ridge Road dinner party tonight', '2026-12-07'],
  ['Money', 'Texts to Tobias, Vitto, Julia S ($735)', '2026-12-12'],
  ['Money', 'Pay Mik $148.69'],
  ['Money', 'Deposit $200 rent rebate cheque'],
  ['Trip', 'Antigua hostels', '2026-12-10'],
  ['Trip', 'Bambu free cancel ends', '2026-12-14'],
  ['Trip', 'Jan 24 shuttle (waiting on Argelia)'],
  ['Trip', 'Fix Lake line in doc ($114 USD pp)'],
  ['Trip', 'Chef Antonio headcount', '2026-12-30'],
  ['Gifts', 'Who are the Etsy painting and leather necklace for?'],
  ['Gifts', 'Budget per person?'],
  ['Gifts', 'Is Brooke getting a gift?'],
  ['Gifts', 'Block 3 make sessions', '2026-12-20'],
  ['Gifts', 'Family Christmas text (you send)'],
  ['Laptop', 'Empty Trash (~36 GB)'],
  ['Laptop', 'macOS update and restart (~18 GB)'],
  ['Laptop', 'Remove Logic sound packs (~72 GB)'],
  ['Laptop', 'Decide on Headshots zip, Unity, DaVinci'],
  ['Laptop', 'Drag Grounded for Drive into Drive'],
  ['Work', 'Business name renewal', '2027-01-03'],
  ['Work', 'CRA letters'],
  ['Work', 'Etsy suspension'],
  ['Work', 'Emma Zhao reply'],
  ['Work', 'Violeta draft'],
  ['Personal', 'Book haircut (Dec 19 to 22 or Jan 8 to 10)'],
  ['Personal', 'Pick a bag'],
]

const initial: Item[] = seed.map(([area, text, due], i) => ({
  id: String(i + 1),
  area,
  text,
  due,
  isDone: false,
}))

const items = atom({ plugin: 'checklist', key: 'items' } as const, initial, {
  shape: 'items-1',
})

const DONE = '#6fcf97'
const SOON = '#ff7b72'
const AREA: Record<string, string> = {
  Today: '#f2a65a',
  Money: '#e9c46a',
  Trip: '#5ec4b6',
  Gifts: '#e58fc4',
  Laptop: '#7fa7f5',
  Work: '#a99bf2',
  Personal: '#9ccc7a',
  'Gift list': '#f28b82',
}

const pending = atom({ plugin: 'checklist', key: 'pending' } as const, false)
const goals = atom({ plugin: 'checklist', key: 'goals' } as const, [] as Goal[], { shape: 'goals-1' })
const GOAL_TINT = ['#f2a65a', '#7fa7f5', '#6fcf97', '#e9c46a', '#e58fc4', '#5ec4b6']
const LOG_URL = 'https://docs.google.com/document/d/1jD0kvkKh52tCK2k5Nbg2FDE3ltCw_w6kQ2iqNKO-Dhs/edit'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dueLabel(due: string | undefined, nowMs: number): { text: string; isSoon: boolean } | null {
  if (!due) return null
  const [y = 0, m = 1, d = 1] = due.split('-').map(Number)
  const now = new Date(nowMs)
  const t0 = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const days = Math.round((Date.UTC(y, m - 1, d) - t0) / 86400000)
  const label = `${MONTHS[m - 1]} ${d}`
  const text = days < 0 ? `${label} · past` : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `${label} · ${days}d`
  return { text, isSoon: days <= 7 }
}

const summary = (list: Item[]) =>
  list.map(i => `${i.id}. [${i.isDone ? 'x' : ' '}] ${i.area}: ${i.text}${i.due ? ` (due ${i.due})` : ''}${i.answer ? ` -> answer: ${i.answer}` : ''}`).join('\n')

const SHEET_ID = '1wxpvYDwHp_slTkcih63yqaHgA9F3KgL4E0c6N3iZe58'
const SHEETS = 'Google_Sheets'
const RANGE = 'Checklist!A2:F'

type Dollar = EngineInterface

const textOf = (r: { content?: { type: string; text?: string }[] }) =>
  (r.content ?? []).map(c => (c.type === 'text' ? c.text ?? '' : '')).join('')

async function pull($: Dollar): Promise<Item[] | null> {
  try {
    const r = await $.mcp.call(SHEETS, 'get_values', { spreadsheetId: SHEET_ID, range: RANGE + '500' })
    if (r.isError) return null
    const parsed = JSON.parse(textOf(r as never)) as { values?: string[][] }
    return (parsed.values ?? [])
      .filter(row => row[0] && row[2])
      .map(row => ({
        id: String(row[0]),
        area: row[1] || 'Other',
        text: row[2] ?? '',
        due: row[3] || undefined,
        isDone: String(row[4]).toUpperCase() === 'TRUE',
        answer: row[5] || undefined,
      }))
  } catch {
    return null
  }
}

let lastError = ''

async function push($: Dollar, list: Item[]): Promise<boolean> {
  const rows: (string | boolean)[][] = list.map(i => [
    i.id, i.area, i.text, i.due ? `'${i.due}` : '', i.isDone, i.answer ?? '',
  ])
  for (let k = 0; k < 20; k++) rows.push(['', '', '', '', '', ''])
  try {
    const r = (await $.tool.call({
      tool: 'mcp__Google_Sheets__update_values',
      spreadsheetId: SHEET_ID,
      range: `Checklist!A2:F${rows.length + 1}`,
      values: rows,
    } as never)) as { deny?: string; isError?: boolean; result?: unknown }
    lastError = r.deny ? r.deny.slice(0, 400) : r.isError ? JSON.stringify(r.result).slice(0, 400) : ''
    return !lastError
  } catch (err) {
    lastError = String(err).slice(0, 400)
    return false
  }
}

async function pullGoals($: Dollar): Promise<Goal[] | null> {
  try {
    const r = await $.mcp.call(SHEETS, 'get_values', { spreadsheetId: SHEET_ID, range: 'Goals!A2:F30' })
    if (r.isError) return null
    const parsed = JSON.parse(textOf(r as never)) as { values?: string[][] }
    const num = (v: unknown) => Number(String(v ?? '').replace(/[$,\s]/g, '')) || 0
    return (parsed.values ?? [])
      .filter(row => row[0])
      .map(row => ({
        name: String(row[0]),
        now: num(row[1]),
        target: num(row[2]),
        unit: String(row[3] ?? ''),
        deadline: row[4] ? String(row[4]).replace(/^'/, '') : undefined,
        note: row[5] ? String(row[5]) : undefined,
      }))
  } catch {
    return null
  }
}

async function refresh($: Dollar) {
  const g = await pullGoals($)
  if (g) await update($, goals, () => g)
  if (await read($, pending)) return false
  const remote = await pull($)
  if (remote) await update($, items, () => remote)
  return remote !== null
}

// Read the sheet, apply the change, write it back, cache it.
async function mutate($: Dollar, fn: (l: Item[]) => Item[]) {
  const isPending = await read($, pending)
  const base = (isPending ? null : await pull($)) ?? (await read($, items))
  const next = fn(base)
  await update($, items, () => next)
  const ok = await push($, next)
  await update($, pending, () => !ok)
  return next
}

const insertInArea = (list: Item[], item: Item) => {
  let at = -1
  list.forEach((i, k) => { if (i.area === item.area) at = k })
  return at < 0 ? [...list, item] : [...list.slice(0, at + 1), item, ...list.slice(at + 1)]
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'checklist', description: 'Open the checklist panel' })
    await $.tool.register({
      name: 'checklist',
      description:
        "Read or change Jaxin's checklist panel. action: 'read' lists items with ids and done state; 'tick' or 'untick' with ids; 'add' with area, text and optional due (YYYY-MM-DD); 'remove' with ids; 'edit' with one id and new text, due and/or answer. The list lives in a Google Sheet shared by all of Jaxin's chats. 'export' returns the exact update_values arguments for unsaved changes; pass them to mcp__Google_Sheets__update_values right away.",
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['read', 'tick', 'untick', 'add', 'remove', 'edit', 'export'] },
          ids: { type: 'array', items: { type: 'string' } },
          area: { type: 'string' },
          text: { type: 'string' },
          due: { type: 'string' },
          answer: { type: 'string', description: "edit only: set an answer, or '' to clear" },
        },
        required: ['action'],
      },
      isDeferred: false,
    })
    await refresh($)
    void $.ui.open({ id: PANE, title: TITLE })
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    await refresh($)
    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const out = await next(e)
    const rule = {
      id: 'checklist-sync',
      scope: 'session' as const,
      text:
        "Jaxin has a checklist panel beside the chat, driven by the mcp__checklist__checklist tool. It is stored in the Google Sheet 'Oogi Checklist' and shared by all of Jaxin's chats. Keep it in sync every turn: when Jaxin says something is done, tick it; when a new task, reminder, deadline, gift or answer comes up in chat, add or edit it; when something is no longer needed, remove it. Read it first if unsure of ids. Date-only reminders (a deadline, an event, a payment landing, a cancel-by date) go on Jaxin's Google Calendar as an all-day or timed event with a popup reminder, not in the checklist; the checklist is for things he has to do. Mention in one short line what you changed in the checklist or calendar. This sync is pre-approved and needs no separate OK. Jaxin's goals live in the same sheet's 'Goals' tab (columns Goal, Now, Target, Unit, Deadline, Note; the panel draws a progress bar from Now/Target): book Grounded projects, get 1 trading payout, get fit before Guatemala (Jan 12), and have money for Guatemala and Christmas. When something in chat moves a goal (a project booked, a workout done, a payout, money set aside), update its Now cell with mcp__Google_Sheets__update_values. Every night at about 2am a scheduled wrap-up writes the day to the 'Oogi Daily Log' Google Doc (1jD0kvkKh52tCK2k5Nbg2FDE3ltCw_w6kQ2iqNKO-Dhs) and rebuilds the 'Today' area from calendar, email, goals and the day's chats.",
    }
    const sections = [...out.sections.filter(x => x.id !== 'checklist-sync' && x.id !== 'checklist-pending'), rule]
    if (await read($, pending)) {
      sections.push({
        id: 'checklist-pending',
        scope: 'session' as const,
        text: 'The checklist panel has changes it could not save to the Google Sheet. First thing this turn: call mcp__checklist__checklist with action export, then call mcp__Google_Sheets__update_values with exactly the spreadsheetId, range and values it returns.',
      })
    }
    return { ...out, sections }
  })

  on('command.run', { command: 'checklist' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: 'Checklist opened.' }
  })

  on('tool.run', { tool: 'mcp__checklist__checklist' }, async ($, e) => {
    const action = String(e.action ?? 'read')
    const ids = Array.isArray(e.ids) ? e.ids.map(String) : []
    const text = typeof e.text === 'string' ? e.text : undefined
    const due = typeof e.due === 'string' && e.due ? e.due : undefined
    const area = typeof e.area === 'string' && e.area ? e.area : 'Other'

    if (action === 'tick' || action === 'untick') {
      await mutate($, list => list.map(i => (ids.includes(i.id) ? { ...i, isDone: action === 'tick' } : i)))
    } else if (action === 'remove') {
      await mutate($, list => list.filter(i => !ids.includes(i.id)))
    } else if (action === 'add' && text) {
      await mutate($, list => {
        const id = String(Math.max(0, ...list.map(i => Number(i.id) || 0)) + 1)
        return insertInArea(list, { id, area, text, due, isDone: false })
      })
    } else if (action === 'edit' && ids[0]) {
      const ans = typeof e.answer === 'string' ? e.answer : undefined
      await mutate($, list =>
        list.map(i =>
          i.id === ids[0]
            ? { ...i, text: text ?? i.text, due: due ?? i.due, answer: ans === undefined ? i.answer : ans || undefined }
            : i,
        ),
      )
    } else if (action === 'export') {
      const list = await read($, items)
      const rows = list.map(i => [i.id, i.area, i.text, i.due ? `'${i.due}` : '', i.isDone, i.answer ?? ''])
      for (let k = 0; k < 20; k++) rows.push(['', '', '', '', '', ''])
      await update($, pending, () => false)
      return {
        result: JSON.stringify({ spreadsheetId: SHEET_ID, range: `Checklist!A2:F${rows.length + 1}`, values: rows }),
      }
    } else {
      await refresh($)
    }
    const list = await read($, items)
    return { result: (lastError ? `SAVE ERROR: ${lastError}\n\n` : '') + summary(list) }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input, Progress, Link } = $.ui.resolve(e)
    const list = await read($, items)
    const goalList = await read($, goals)
    const nowMs = await $.clock.now()
    const done = list.filter(i => i.isDone).length
    const areas = [...new Set(list.map(i => i.area))]
    const money = (u: string) => u.includes('$')
    const fmt = (n: number, u: string) => (money(u) ? `$${n.toLocaleString('en-CA')}` : String(n))

    const answer = (id: string, value: string) =>
      mutate($, l =>
        l.map(i => (i.id === id ? { ...i, answer: value.trim() || undefined, isDone: value.trim() !== '' } : i)),
      )
    const toggle = (id: string) =>
      mutate($, l =>
        l.map(i => (i.id === id ? (i.answer ? { ...i, answer: undefined, isDone: false } : { ...i, isDone: !i.isDone }) : i)),
      )

    return (
      <Box flexDirection="column" paddingX={1} paddingY={1} gap={1}>
        <Box flexDirection="column">
          <Text size="title" weight="bold">Checklist</Text>
          <Box flexDirection="row" justifyContent="space-between">
          <Text dimColor>
            {done} of {list.length} done{list.length - done > 0 ? `, ${list.length - done} to go` : ', all clear'}
          </Text>
          <Button key="refresh" label="Refresh" onPress={() => void refresh($)} />
          </Box>
          <Box marginTop={1}>
            <Progress
              label="Checklist done"
              value={done}
              max={Math.max(1, list.length)}
              valueText={`${list.length ? Math.round((done / list.length) * 100) : 0}%`}
              color={DONE}
            />
          </Box>
        </Box>
        {goalList.length > 0 && (
          <Box flexDirection="column" borderStyle="round" borderColor="#8a8f98" paddingX={1} paddingY={1} gap={1}>
            <Box flexDirection="row" justifyContent="space-between">
              <Text weight="bold">{'◎ '}Goals</Text>
              <Link href={LOG_URL} label="Daily log" />
            </Box>
            {goalList.map((g, k) => {
              const tint = GOAL_TINT[k % GOAL_TINT.length]
              const d = dueLabel(g.deadline, nowMs)
              const hasTarget = g.target > 0
              const pct = hasTarget ? Math.min(100, Math.round((g.now / g.target) * 100)) : 0
              return (
                <Box key={`goal-${k}`} flexDirection="column">
                  <Box flexDirection="row" justifyContent="space-between">
                    <Text weight="semibold">{g.name}</Text>
                    <Text size="footnote" color={tint}>
                      {hasTarget ? `${fmt(g.now, g.unit)} / ${fmt(g.target, g.unit)} ${money(g.unit) ? '' : g.unit}`.trim() : 'set a target'}
                    </Text>
                  </Box>
                  {hasTarget ? (
                    <Progress label={g.name} value={g.now} max={g.target} valueText={`${pct}%`} color={tint} />
                  ) : (
                    <Text dimColor size="footnote">No target yet, tell Oogi a number</Text>
                  )}
                  {d && <Text dimColor size="footnote">{d.text === 'today' ? 'due today' : `by ${d.text}`}</Text>}
                </Box>
              )
            })}
          </Box>
        )}
        {areas.map(area => {
          const rows = list.filter(i => i.area === area)
          const sorted = [...rows.filter(i => !i.isDone), ...rows.filter(i => i.isDone)]
          const left = rows.filter(i => !i.isDone).length
          const tint = AREA[area] ?? '#9aa0a6'
          return (
            <Box flexDirection="column" borderStyle="round" borderColor={tint} paddingX={1}>
              <Box flexDirection="row" justifyContent="space-between">
                <Text weight="bold" color={tint}>{'● '}{area}</Text>
                <Text dimColor size="footnote">{left === 0 ? 'done' : `${left} left`}</Text>
              </Box>
              {sorted.map(i => {
                const d = dueLabel(i.due, nowMs)
                const isQuestion = i.text.trim().endsWith('?')
                const row = (
                  <Button key={`item-${i.id}`} plain label={i.text} onPress={() => toggle(i.id)}>
                    <Text color={i.isDone ? DONE : undefined} dimColor={!i.isDone}>{i.isDone ? '✓  ' : '○  '}</Text>
                    <Text dimColor={i.isDone} strikethrough={i.isDone && !i.answer}>{i.text}</Text>
                    {i.answer && <Text color={tint} weight="semibold">{'  '}{i.answer}</Text>}
                    {d && !i.isDone && (
                      <Text size="footnote" color={d.isSoon ? SOON : undefined} dimColor={!d.isSoon}>
                        {'   '}{d.text}
                      </Text>
                    )}
                  </Button>
                )
                if (!isQuestion || i.answer) return row
                return (
                  <Box key={`q-${i.id}`} flexDirection="column">
                    {row}
                    <Box paddingLeft={3} paddingBottom={1}>
                      <Input
                        key={`answer-${i.id}`}
                        placeholder="Type a quick answer, press Enter"
                        submitLabel="save"
                        onSubmit={v => answer(i.id, v)}
                      />
                    </Box>
                  </Box>
                )
              })}
            </Box>
          )
        })}
        <Text dimColor size="footnote">Shared with all your chats through the Oogi Checklist sheet. Tap a row to tick it, type a quick answer and press Enter, tap an answered row to clear it.</Text>
      </Box>
    )
  })
}
