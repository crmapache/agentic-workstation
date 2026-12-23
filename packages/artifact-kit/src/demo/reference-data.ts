import { group, example, section } from './make.ts'
import type { Loose } from './make.ts'

/** Вторая половина витрины: таблицы, планы, медиа, код, живые блоки. */
export const dataBlocks: Loose[] = [
  group('Tables and lists', 'Facts, people, options and scores.'),
  section('Table', 'full', {
    type: 'table',
    head: ['Project', 'Runs', 'Hours', 'Trend', 'No errors', ''],
    sort: true,
    filter: 'Find a project',
    rows: [
      [
        'agentic-workstation',
        118,
        17.4,
        { trend: [6, 9, 8, 13, 15, 18, 22] },
        { meter: 94 },
        { badge: 'ahead', tone: 'good' },
      ],
      ['callmate', 64, 8.1, { trend: [12, 11, 13, 10, 12, 11, 12] }, { meter: 91 }, ''],
      [
        'arena',
        52,
        6.9,
        { trend: [4, 8, 6, 9, 12, 9, 10] },
        { meter: 88 },
        { badge: 'many retries', tone: 'warn' },
      ],
      ['typist', 31, 3.6, { trend: [9, 8, 8, 6, 5, 4, 4] }, { meter: 97 }, ''],
    ],
    total: ['Total', 265, 36, '', '', ''],
  }),
  section('Who can do what', 'half', example('features')),
  section('People', 'half', example('people')),
  section('Facts', 'full', example('facts')),
  section('Scores', 'half', example('rating')),
  section('Ranking', 'half', example('ranks')),
  section('For and against', 'full', example('proscons')),
  section('Options', 'full', example('options')),
  section('Plans', 'full', example('plans')),
  group('Plans and links', 'What goes after what, who talks to whom.'),
  section('Schedule', 'full', example('gantt')),
  section('Steps', 'full', example('steps')),
  section('In order', 'half', example('timeline')),
  section('Checklist', 'half', example('checks')),
  section('Board', 'full', example('board')),
  section('What to do first', 'half', example('matrix')),
  section('Month', 'half', example('month')),
  section('Tree', 'full', example('tree')),
  section('Who tells whom', 'full', example('sequence')),
  section('Diagram', 'full', example('diagram')),
  group('Media', 'Pictures, video, sound, maps and files.'),
  section('Picture', 'half', {
    type: 'image',
    src: 'demo:volcano.svg',
    caption: 'A picture with a caption. Click to open it large.',
  }),
  section('Slide to compare', 'half', {
    type: 'slider',
    before: 'demo:before.svg',
    after: 'demo:after.svg',
    caption: 'Drag the handle, or use the arrow keys.',
  }),
  section('Marks on a picture', 'full', example('marks', { src: 'demo:after.svg' })),
  section('Gallery', 'full', {
    type: 'gallery',
    items: [
      { src: 'demo:lake.svg', caption: 'The lake in the morning' },
      { src: 'demo:forest.svg', caption: 'A hanging bridge' },
      { src: 'demo:volcano.svg', caption: 'The volcano after rain' },
    ],
  }),
  section('Video', 'half', {
    type: 'video',
    src: 'demo:demo.mp4',
    poster: 'demo:demo.jpg',
    caption: 'Picking a block and leaving a comment.',
  }),
  section('Map', 'half', example('map')),
  section('In a browser', 'half', example('screen', { src: 'demo:after.svg' })),
  section('On a phone', 'half', { type: 'screen', frame: 'phone', src: 'demo:volcano.svg' }),
  section('Colors', 'full', example('swatches')),
  section('Sound', 'half', example('audio', { src: 'demo:note.m4a' })),
  section('Link', 'half', example('link')),
  section('Files', 'full', {
    type: 'files',
    items: [{ src: 'demo:demo.mp4', note: 'eight seconds' }, { src: 'demo:note.m4a' }],
  }),
  group('Code', 'Snippets, changes, commands and folders.'),
  section('Snippet', 'half', example('code')),
  section('Folders', 'half', example('folders')),
  section('Changes', 'half', example('diff')),
  section('Commands', 'half', example('terminal')),
  section('Request', 'full', example('endpoint')),
  section('Data', 'full', example('schema')),
  group('Interactive', 'Things a reader can press.'),
  section('Tabs', 'half', {
    type: 'tabs',
    items: [
      {
        name: 'Summary',
        blocks: [
          {
            type: 'text',
            text: 'One place for several views of the same thing. The rest of the page does not jump when you switch.',
          },
        ],
      },
      { name: 'Numbers', blocks: [example('bars')] },
      { name: 'Next', blocks: [example('checks')] },
    ],
  }),
  section('Questions', 'half', {
    type: 'faq',
    items: [
      {
        question: 'Does a guest need an account?',
        answer: 'No. A guest types a name once, and the browser remembers it.',
      },
      {
        question: 'What if I make a page private again?',
        answer: 'The link stops opening. A copy someone saved stays with them.',
      },
      {
        question: 'Can an agent share a page on its own?',
        answer: 'Only when you ask, and only after you confirm.',
      },
    ],
  }),
  section('Buttons', 'full', example('buttons')),
]
