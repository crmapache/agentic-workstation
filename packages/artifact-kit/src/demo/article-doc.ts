/** Статья: почти один текст. Проверяет колонку для чтения, содержание, сноски и длинные абзацы. */
export const articleDoc = {
  title: 'How to hand work to an agent',
  lead: 'Most bad results start before the agent writes a line. Notes from half a year of giving tasks to Claude Code and Codex.',
  kind: 'article',
  lang: 'en',
  foot: 'A sample page: the story and the numbers are made up.',
  blocks: [
    {
      type: 'lead',
      text: 'In June I kept a list of every task I had to give twice. By August it had 61 lines. I expected to find weak models or missing tools in there. Almost all of it was me: I had asked for something without saying what it was for, or how I would know it was finished.',
    },
    {
      type: 'text',
      text: 'What follows is what I changed. None of it is clever, and most of it would work on a new colleague just as well.',
    },
    {
      type: 'section',
      title: 'Say what done looks like',
      blocks: [
        {
          type: 'text',
          text: 'My first tasks sounded like this: “Fix the slow list.” The agent did fix something. It cached a request, the list got faster on my machine, and two days later it was slow again for everyone with more than a thousand rows.\n\nThe task had no finish line. Now I write the end state first and the problem second:',
        },
        {
          type: 'quote',
          text: 'The list opens in under 300 ms with 5,000 rows. Show me the timing before and after.',
        },
        {
          type: 'text',
          text: 'The exact number matters less than the fact that somebody can check it.[^1] When I cannot say how we will know, I am not ready to hand the task over.',
        },
      ],
    },
    {
      type: 'section',
      title: 'Give the reason too',
      blocks: [
        {
          type: 'text',
          text: '“Rename this button” is an order. “Rename this button, because people think it deletes the project” is a task. In the second case the agent noticed that the confirm window used the same wrong word, and the help page too.',
        },
        { type: 'pull', text: 'An agent that knows the reason can disagree with you.' },
        {
          type: 'text',
          text: 'That happens about once a week. I ask for a setting, and the answer is that the setting already exists under another name.',
        },
      ],
    },
    {
      type: 'section',
      title: 'Show the thing',
      blocks: [
        {
          type: 'text',
          text: 'Words are a slow way to describe a screen. One screenshot with an arrow has replaced most of my paragraphs. The order that works for me:',
        },
        {
          type: 'list',
          numbered: true,
          items: [
            '**The exact place.** A file, a screen, a link to the card. “Somewhere in settings” costs a few minutes of searching every time.',
            '**One good example from the same project.** “Make it like the tracker row” carries the spacing, the names and the tests along with it.',
            '**What was already tried.** Otherwise the first thing you get back is the thing that did not work on Monday.',
          ],
        },
        {
          type: 'image',
          src: 'demo:after.svg',
          caption:
            'The same screen after the agent got one example to follow instead of a page of rules.',
        },
      ],
    },
    {
      type: 'section',
      title: 'Decide what it may do alone',
      blocks: [
        {
          type: 'text',
          text: 'I used to approve everything by hand and got tired by noon, which is when I started approving without reading. Now the line is drawn in advance:',
        },
        {
          type: 'terms',
          items: [
            { term: 'Read anything', text: 'Always fine, no questions.' },
            {
              term: 'Run tests',
              text: 'Fine, and expected. A result without a run does not count as a result.',
            },
            {
              term: 'Send, pay, delete',
              text: 'Ask every time. A message under my name cannot be taken back.',
            },
          ],
        },
        {
          type: 'text',
          text: 'The same goes for commands. `git status` never needs a question, `git push --force` always does.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'A small habit that paid off',
          text: 'When an agent asks for the same permission three times in one day, I stop and decide once.',
        },
        {
          type: 'code',
          name: 'the note I start with now',
          code: 'Goal: the list opens in under 300 ms with 5,000 rows\nWhy: support gets two complaints a week\nDone when: timing before and after, all tests pass',
        },
      ],
    },
    { type: 'divider' },
    {
      type: 'notes',
      items: [
        '300 ms is a habit, not a law. For a page people open once a month I would accept a second.',
      ],
    },
  ],
}
