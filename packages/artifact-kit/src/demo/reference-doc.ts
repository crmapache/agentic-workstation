import { group, example, section } from './make.ts'
import { dataBlocks } from './reference-data.ts'

/**
 * Витрина: каждый блок кита хотя бы раз. По ней смотрят глазами (`pnpm dev`), меряют выравнивание и
 * проверяют полноту: новый блок без примера здесь роняет тест.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const CLAUDE = [38, 44, 51, 29, 47, 18, 15]

const HEAT = DAYS.map((_, day) =>
  Array.from({ length: 12 }, (_, hour) =>
    Math.round(
      (day > 4 ? 0.35 : 1) * Math.max(0, 9 - Math.abs(hour - 4) * 1.6 + ((hour * 7 + day * 5) % 4)),
    ),
  ),
)
const YEAR = Array.from({ length: 357 }, (_, i) => {
  const week = (i + 4) % 7
  const wave = 5 + 4 * Math.sin(i / 23) + ((i * 37) % 7) - 3

  return i > 176 && i < 189
    ? 0
    : Math.max(0, Math.round(wave * (week === 0 || week === 6 ? 0.25 : 1)))
})
const DOTS = Array.from({ length: 26 }, (_, i) => ({
  name: `Task ${i + 401}`,
  x: 4 + ((i * 17) % 35),
  y: Number((0.3 + ((i * 17) % 35) / (i % 3 ? 11 : 19) + (i % 4) * 0.12).toFixed(1)),
  group: i % 3 ? 0 : 1,
}))

export const referenceDoc = {
  title: 'Every element of a page',
  lead: 'Agents build any artifact out of these blocks. They bring no colors or fonts of their own, so pages always look related.',
  kind: 'reference',
  lang: 'en',
  foot: 'The data is made up to show the elements.',
  blocks: [
    group('Text', 'For pages people read from top to bottom.'),
    {
      type: 'summary',
      items: [
        'A page starts with the point, so nobody has to scroll for it',
        'Every block works on a phone too',
        'The agent picks blocks, the page keeps the style',
      ],
    },
    section('Paragraph', 'half', example('text'), {
      type: 'text',
      small: true,
      text: 'A quiet side note under the text.[^1]',
    }),
    section(
      'Lists',
      'half',
      { type: 'list', items: ['A plain list, the dot takes the page color', 'The second item'] },
      example('list'),
    ),
    section('Quote', 'half', example('quote')),
    section('Big phrase', 'half', example('pull')),
    section('Terms', 'half', example('terms')),
    section('Formula', 'half', example('formula')),
    section('Conversation', 'full', {
      type: 'chat',
      lines: [
        { who: 'Anna Reyes', text: 'Can we show the page to the client on Friday?' },
        { who: 'Max', text: 'Yes. I want to check the numbers first.', mine: true },
        { who: 'Max', text: 'Two of them came from the old table.', mine: true },
        { who: 'Anna Reyes', text: 'Then Friday afternoon, after lunch.' },
      ],
    }),
    section(
      'Callouts',
      'full',
      {
        type: 'pair',
        blocks: [
          {
            type: 'callout',
            tone: 'info',
            title: 'Note',
            text: 'Good to know, nothing to do right now.',
          },
          {
            type: 'callout',
            tone: 'good',
            title: 'It worked',
            text: 'The result all of this was for.',
          },
          {
            type: 'callout',
            tone: 'warn',
            title: 'Careful',
            text: 'A place where it is easy to slip.',
          },
          {
            type: 'callout',
            tone: 'bad',
            title: 'It broke',
            text: 'What happened and what to do next.',
          },
        ],
      },
      { type: 'divider' },
      { type: 'heading', text: 'A heading inside a section' },
      { type: 'text', text: 'The section goes on under it.' },
    ),
    group('Numbers', 'One value, a goal, a share. Often enough without a chart.'),
    {
      type: 'stats',
      items: [
        {
          label: 'With a trend',
          value: 1284,
          trend: [12, 14, 13, 17, 16, 19, 22, 21, 26],
          note: '12% more',
          tone: 'good',
          dir: 'up',
        },
        {
          label: 'Less is better',
          value: 6.4,
          unit: 'h',
          trend: [30, 28, 29, 24, 22, 19, 20, 16, 14],
          note: 'was 8.1 h',
          tone: 'good',
          dir: 'down',
        },
        {
          label: 'Got worse',
          value: '$4.2M',
          trend: [20, 24, 23, 26, 22, 19, 18, 15, 13],
          note: '6% less',
          tone: 'bad',
          dir: 'down',
        },
        { label: 'Nothing to compare', value: 92, unit: '%', note: 'about the same' },
      ],
    },
    section('Rings', 'half', example('rings')),
    section('Goals', 'half', example('goals')),
    section('Shares', 'half', example('share')),
    section('Donut', 'half', example('donut')),
    group('Charts', 'Point at any of them to see exact values.'),
    section('Lines', 'full', {
      type: 'lines',
      title: 'Runs a day',
      note: 'monthly average',
      cats: MONTHS,
      target: { name: 'plan', value: 70 },
      series: [
        { name: 'Claude', values: [12, 18, 22, 31, 38, 41, 47, 45, 58, 63, 72, 78] },
        { name: 'Codex', values: [4, 6, 5, 11, 14, 22, 21, 28, 30, 37, 35, 44] },
        { name: 'Other', values: [2, 2, 3, 3, 5, 4, 6, 8, 7, 9, 12, 11] },
      ],
    }),
    section('Layers', 'half', {
      type: 'areas',
      title: 'What the hours were made of',
      unit: ' h',
      cats: MONTHS,
      series: [
        { name: 'Code', values: [9, 12, 14, 17, 19, 22, 24, 23, 29, 31, 34, 36] },
        { name: 'Tests', values: [4, 5, 7, 8, 9, 12, 13, 15, 16, 18, 19, 22] },
        { name: 'Search', values: [3, 4, 4, 6, 6, 7, 9, 8, 10, 11, 12, 12] },
      ],
    }),
    section('One line', 'half', {
      type: 'lines',
      title: 'Window memory',
      unit: ' MB',
      cats: ['9 AM', '10 AM', '11 AM', '12 PM', '1 PM', '2 PM', '3 PM', '4 PM'],
      series: [{ name: 'IDE', values: [310, 342, 398, 520, 471, 488, 402, 391] }],
    }),
    section('Stacked columns', 'half', example('columns')),
    section('Columns side by side', 'half', {
      type: 'columns',
      title: 'This week and last week',
      cats: DAYS,
      grouped: true,
      series: [
        { name: 'This week', values: CLAUDE },
        { name: 'Last week', values: [31, 40, 42, 35, 39, 21, 9] },
      ],
    }),
    section('Bars', 'half', example('bars')),
    section('Above and below zero', 'half', {
      type: 'bars',
      title: 'Change since November',
      unit: '%',
      items: [
        { label: 'Speed', value: 24 },
        { label: 'Tests', value: 11 },
        { label: 'Memory', value: -9 },
        { label: 'Errors', value: -31 },
      ],
    }),
    section('Before and after', 'half', example('change')),
    section('Shares by row', 'half', example('shares')),
    section('Distribution', 'half', {
      type: 'columns',
      title: 'Length of a run',
      note: 'minutes',
      cats: MONTHS.map((_, i) => String(i + 1)),
      tight: true,
      series: [{ name: 'Runs', values: [6, 14, 31, 47, 58, 52, 39, 27, 18, 11, 6, 3] }],
    }),
    section('Funnel', 'half', example('funnel')),
    section('Dots', 'half', {
      type: 'dots',
      title: 'Do longer tasks cost more?',
      groups: ['Claude', 'Codex'],
      x: { name: 'Minutes' },
      y: { name: 'Cost', prefix: '$' },
      points: DOTS,
    }),
    section('Bubbles', 'half', example('dots')),
    section('Web', 'half', example('radar')),
    section('Flows', 'half', example('flows')),
    section('Waterfall', 'half', example('waterfall')),
    section('Areas', 'half', example('treemap')),
    section('Heat map', 'half', {
      type: 'heat',
      title: 'Runs by hour',
      note: 'stronger color, more runs',
      name: 'Runs',
      rows: DAYS,
      cols: Array.from(
        { length: 12 },
        (_, i) => `${(i + 8) % 12 || 12} ${i + 8 < 12 ? 'AM' : 'PM'}`,
      ),
      values: HEAT,
    }),
    section('Profile', 'half', example('profile')),
    section('A year by day', 'full', {
      type: 'year',
      title: 'Cards closed in 2026',
      note: 'a gap in July is a vacation',
      name: 'Cards',
      start: '2026-01-01',
      values: YEAR,
    }),
    ...dataBlocks,
    { type: 'notes', items: ['A footnote. The arrow leads back to the text.'] },
  ],
}
