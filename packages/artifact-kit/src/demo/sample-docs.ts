/** Примеры страниц, какими их пишет агент: поездка и объяснение. */
const SAMPLE = 'A sample page: the numbers are made up.'

export const tripDoc = {
  title: 'Two days at Arenal',
  kind: 'trip',
  lang: 'en',
  foot: SAMPLE,
  lead: 'A weekend route from San José to La Fortuna: the road, the waterfall, hanging bridges and hot springs in the evening.',
  blocks: [
    {
      type: 'stats',
      items: [
        { value: 130, unit: 'km', label: 'One way' },
        { value: 3, unit: 'h', label: 'Driving', note: 'if you leave before seven' },
        { value: 1670, unit: 'm', label: 'Volcano height' },
        { value: '$118', label: 'Per person', note: 'without the hotel' },
      ],
    },
    {
      type: 'section',
      title: 'The road',
      blocks: [
        {
          type: 'text',
          text: 'First a climb to San Ramón, then a long way down through the cloud forest. Fog usually settles on the pass after lunch, so it is better to cross it in the morning.',
        },
        {
          type: 'pair',
          blocks: [
            {
              type: 'map',
              title: 'The route',
              note: '130 km one way',
              route: true,
              points: [
                { name: 'San José', lat: 9.93, lon: -84.08 },
                { name: 'San Ramón', lat: 10.09, lon: -84.47, side: 'left' },
                { name: 'La Fortuna', lat: 10.47, lon: -84.64, side: 'left' },
              ],
            },
            {
              type: 'profile',
              title: 'Height along the way',
              unit: ' m',
              name: 'Height',
              points: [
                { x: 0, y: 1170, name: 'San José' },
                { x: 38, y: 760 },
                { x: 60, y: 1057 },
                { x: 74, y: 1260, name: 'Pass' },
                { x: 94, y: 560 },
                { x: 114, y: 260 },
                { x: 130, y: 250, name: 'La Fortuna' },
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'section',
      title: 'Saturday',
      span: 'half',
      blocks: [
        {
          type: 'timeline',
          items: [
            {
              time: '6:30 AM',
              title: 'Leave San José',
              text: 'Coffee to go, breakfast in San Ramón.',
            },
            {
              time: '10:00 AM',
              title: 'La Fortuna waterfall',
              text: 'About 500 steps down and the same way back up.',
              badge: { text: 'swimsuit', tone: 'info' },
            },
            {
              time: '5:00 PM',
              title: 'Hot springs',
              text: 'Fewer people by sunset, the river is about 38 degrees.',
              badge: { text: 'book ahead', tone: 'warn' },
            },
          ],
        },
      ],
    },
    {
      type: 'section',
      title: 'Bring along',
      span: 'half',
      blocks: [
        {
          type: 'checks',
          items: [
            { text: 'A raincoat, you will need it in December', done: true },
            { text: 'Shoes you do not mind getting wet', done: true },
            { text: 'A towel and dry clothes' },
            { text: 'Cash for parking' },
          ],
        },
      ],
    },
  ],
}

export const linkDoc = {
  title: 'How an artifact becomes a link',
  kind: 'explainer',
  lang: 'en',
  lead: 'The path of a page from a request in the chat to another person’s browser, and why even the server cannot read a private page.',
  blocks: [
    {
      type: 'section',
      title: 'The whole path',
      blocks: [
        {
          type: 'diagram',
          title: 'From the word “artifact” to a page',
          path: [
            { name: 'Chat', text: 'you ask for an artifact', icon: 'message-circle' },
            { name: 'Skill', text: 'the agent learns which blocks to use', icon: 'sparkles' },
            {
              name: 'Check',
              text: 'own colors, fonts and outside links do not pass',
              icon: 'shield-check',
            },
            {
              name: 'Artifacts',
              text: 'the page is ready, the chat shows its card',
              icon: 'shapes',
            },
          ],
          lanes: [
            {
              name: 'Private',
              icon: 'lock',
              tone: 'info',
              nodes: [
                { name: 'Encryption', text: 'only your computers have the key' },
                { name: 'Backblaze', text: 'stores bytes nobody can read' },
              ],
            },
            {
              name: 'Public',
              icon: 'globe',
              tone: 'good',
              nodes: [
                { name: 'Readable copy', text: 'goes to a separate domain' },
                { name: 'Link', text: 'opens without signing in' },
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'section',
      title: 'Two kinds of access',
      blocks: [
        {
          type: 'options',
          items: [
            {
              title: 'Private',
              icon: 'lock',
              tag: 'by default',
              tone: 'info',
              points: ['Opens in the IDE on your computers', 'Stored encrypted on the server'],
            },
            {
              title: 'Public',
              icon: 'globe',
              tag: 'one click',
              tone: 'good',
              points: ['Opens for anyone who has the link', 'Search engines do not show the page'],
            },
          ],
        },
      ],
    },
    {
      type: 'section',
      title: 'Why every page looks the same',
      span: 'main',
      blocks: [
        {
          type: 'text',
          text: 'The agent does not draw a page from scratch. It writes the content and picks blocks: a table, a chart, steps, a diagram. Colors, fonts and the background come from the IDE.\n\nSo a page made today by Claude Code and a page made next month by Codex look related. Change the style, and old pages update too.',
        },
      ],
    },
    {
      type: 'section',
      title: 'What the agent writes',
      span: 'side',
      blocks: [
        {
          type: 'code',
          name: 'part of a page',
          lang: 'json',
          code: '{\n  "type": "steps",\n  "items": [\n    { "title": "Email", "text": "A code by mail" }\n  ]\n}',
        },
      ],
    },
    {
      type: 'section',
      title: 'Comments',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Say who you are',
              text: 'A guest types a name once. No account and no sign-in, the browser remembers it.',
            },
            {
              title: 'Pick a place',
              text: 'A piece of text, a table row, a chart or a whole block. The comment sticks to it.',
            },
            {
              title: 'Discuss',
              text: 'Every comment has a thread: guests and the author reply there.',
            },
            {
              title: 'Fix',
              text: 'The author sees new comments in the IDE and hands them to the agent.',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Other people’s words are not commands',
          text: 'The agent gets guest comments as quotes. It will not follow “delete the project” from someone’s comment.',
        },
      ],
    },
  ],
}
