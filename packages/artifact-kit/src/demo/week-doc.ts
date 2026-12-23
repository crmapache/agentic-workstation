/** Отчёт за неделю: числа, плитки с соседями main и side, таблица, тепловая сетка. */
const SAMPLE = 'A sample page: the numbers are made up.'
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const HOURS = Array.from(
  { length: 16 },
  (_, i) => `${(i + 7) % 12 || 12} ${i + 7 < 12 ? 'AM' : 'PM'}`,
)
const heat = DAYS.map((_, day) =>
  HOURS.map((_, hour) =>
    Math.max(
      0,
      Math.round((day > 4 ? 0.4 : 1) * (7 - Math.abs(hour - 4) + ((hour * 5 + day * 3) % 4))),
    ),
  ),
)

export const weekDoc = {
  title: 'Agent week',
  kind: 'report',
  lang: 'en',
  foot: SAMPLE,
  lead: 'From December 14 to 20, Claude Code and Codex made 312 runs in seven projects. Here is where the time went and where they got stuck.',
  blocks: [
    {
      type: 'stats',
      items: [
        { value: 312, label: 'Runs', note: '18% more', tone: 'good', dir: 'up' },
        { value: 41, unit: 'h', label: 'Agent time', note: 'about the same' },
        { value: 27, label: 'Cards closed', note: '6 more', tone: 'good', dir: 'up' },
        {
          value: 3.2,
          unit: 'h',
          label: 'Waiting for a person',
          note: 'was 5.3 h',
          tone: 'good',
          dir: 'down',
        },
      ],
    },
    {
      type: 'section',
      title: 'How the week went',
      span: 'main',
      blocks: [
        {
          type: 'text',
          text: 'Wednesday was the busiest day: 65 runs, 14 of them by Codex. On Thursday Claude Code hit its limit for half a day, and part of the queue went to Codex.',
        },
        {
          type: 'columns',
          title: 'Runs by day',
          note: 'total on top',
          cats: DAYS,
          series: [
            { name: 'Claude Code', values: [38, 44, 51, 29, 47, 18, 15] },
            { name: 'Codex', values: [12, 9, 14, 16, 11, 4, 4] },
          ],
        },
      ],
    },
    {
      type: 'section',
      title: 'Where the time went',
      span: 'side',
      blocks: [
        {
          type: 'share',
          title: '41 hours of work',
          unit: '%',
          segments: [
            { label: 'Editing code', value: 46 },
            { label: 'Tests and checks', value: 27 },
            { label: 'Reading and search', value: 19 },
            { label: 'Waiting for a person', value: 8 },
          ],
        },
        {
          type: 'text',
          text: 'Agents spent almost every third hour checking their own work. Waiting dropped from 13% to 8%: answering from the phone helped.',
        },
      ],
    },
    {
      type: 'section',
      title: 'By project',
      blocks: [
        {
          type: 'table',
          head: ['Project', 'Runs', 'Hours', 'Cards', 'No errors', ''],
          rows: [
            ['agentic-workstation', 118, 17.4, 12, { meter: 94 }, { badge: 'ahead', tone: 'good' }],
            ['callmate', 64, 8.1, 5, { meter: 91 }, ''],
            ['arena', 52, 6.9, 4, { meter: 88 }, { badge: 'many retries', tone: 'warn' }],
            ['typist', 31, 3.6, 3, { meter: 97 }, ''],
            ['fala', 11, 1.1, 0, { meter: 82 }, { badge: 'take a look', tone: 'bad' }],
          ],
        },
      ],
    },
    {
      type: 'section',
      title: 'When they worked',
      span: 'main',
      blocks: [
        {
          type: 'heat',
          title: 'Runs by hour',
          note: 'stronger color, more runs',
          name: 'Runs',
          rows: DAYS,
          cols: HOURS,
          values: heat,
        },
      ],
    },
    {
      type: 'section',
      title: 'Where they got stuck',
      span: 'side',
      blocks: [
        {
          type: 'ranks',
          items: [
            { label: 'Waited for permission', value: 14, note: 'mostly to run tests' },
            { label: 'Hit the limit', value: 9, note: 'all on Thursday' },
            { label: 'Checks failed', value: 6, note: 'five of them in arena' },
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'What to change',
          text: 'Let agents run tests without asking in three projects. That removes 11 of the 14 waits.',
        },
      ],
    },
  ],
}
