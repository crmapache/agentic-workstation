import type { Thread, Message } from '../comments/thread.ts'
import { OWNER } from '../comments/thread.ts'
import { DEMO_GUEST } from './local-host.ts'

/** Начальные ветки примеров: время - минутами назад, подпись считается под язык того, кто смотрит. */
const born = Date.now()
const say = (
  id: string,
  uid: string,
  by: string,
  minutes: number,
  text: string,
  ai?: string,
): Message => ({
  id,
  uid,
  by,
  ...(ai && { ai }),
  time: born - minutes * 60_000,
  text,
})

export const SEEDS: Record<string, Thread[]> = {
  week: [
    {
      id: 's1',
      at: { quote: 'part of the queue went to Codex' },
      messages: [
        say('m1', 'lena', 'Lena', 960, 'How much did that cost? Codex is on another plan.'),
        say(
          'm2',
          OWNER,
          'Max',
          900,
          'It fit into the monthly limit, nothing extra. I will add a line to the table.',
        ),
        say('m6', OWNER, 'Claude', 850, 'Added: the table now shows both plans.', 'claude'),
      ],
    },
    {
      id: 's2',
      at: { block: 'arena' },
      messages: [
        say(
          'm3',
          'marco',
          'Marco',
          50,
          'The retries came from new tests. They were fixed on Friday, so this number should drop next week.',
        ),
      ],
    },
    // Ветка самого гостя: ему ответили, пока его не было (ADR 0305).
    {
      id: 's4',
      at: { block: 'Runs by hour' },
      messages: [
        say('m7', DEMO_GUEST, 'Corey', 240, 'Why is there nothing at night?'),
        say(
          'm8',
          OWNER,
          'Max',
          30,
          'The queues waited for a yes from a person. I will add a line about it.',
        ),
        say('m9', OWNER, 'Claude', 5, 'Added the line under the chart.', 'claude'),
      ],
    },
    {
      id: 's3',
      at: { quote: 'Let agents run tests without asking' },
      resolved: true,
      messages: [
        say('m4', 'lena', 'Lena', 960, 'Agreed, let’s do it.'),
        say('m5', OWNER, 'Max', 80, 'Done, turned it on in three projects.'),
      ],
    },
  ],
  trip: [
    {
      id: 's1',
      at: { block: 'Hot springs' },
      messages: [say('m1', 'lena', 'Lena', 90, 'Shall we take the evening ticket? It is cheaper.')],
    },
  ],
}
