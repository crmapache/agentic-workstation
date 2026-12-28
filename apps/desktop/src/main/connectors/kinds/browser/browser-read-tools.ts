import { numberArg, stringArg, booleanArg, ToolOutput } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { BrowserAgent } from '../../../browser/browser-agent'
import { BrowserError } from '../../../browser/browser-error'
import { isProfileNamed } from '../../../browser/browser-hub'
import { formatConsole } from '../../../browser/console-log'
import { pageHeader } from '../../../browser/page-read'
import { scrollLine } from '../../../browser/page-scroll-info'
import { rememberSeen } from '../../../browser/page-send'
import { screenshot } from '../../../browser/page-shot'
import { snapshot } from '../../../browser/page-snapshot'
import { schema, tabArg, agentCall, TAB_PROPERTY } from './browser-args'
import { shotArg, sinceArg } from './browser-look-args'
import { tabLines } from './browser-tab-list'

/** Инструменты чтения браузера: профили, вкладки, снимок, картинка, консоль. */
export const BROWSER_READ_TOOLS: NativeTool<BrowserAgent>[] = [
  {
    name: 'profiles',
    description:
      'List the Chrome profiles connected to Agentic Workstation: key, name, the Chrome profile it is (as the user sees it in Chrome), browser.',
    access: 'read',
    inputSchema: schema({}),
    run: (_args, agent) =>
      Promise.resolve(
        agent.profiles().map(({ key, name, chromeProfile, browser }) => ({
          profile: key,
          name,
          chromeProfile,
          browser,
        })),
      ),
  },
  {
    name: 'tabs',
    description:
      'List open tabs of the connected Chrome profiles (or one profile), one line per tab: reference, title, URL, active, tab group, and whether you already hold it. Filter with "query" on long lists. Pass a reference to "take" or to any tool\'s "tab" to work in that tab.',
    access: 'read',
    inputSchema: schema({
      profile: {
        type: 'string',
        description: 'Profile key, name or Chrome profile. Default: all profiles.',
      },
      query: {
        type: 'string',
        description: 'Only tabs whose title or URL contains this text (any case).',
      },
      limit: { type: 'number', description: 'At most this many tabs (default 50, max 200).' },
    }),
    run: async (args, agent, call) => {
      const wanted = stringArg(args, 'profile')
      const session = agent.session(agentCall(call))
      const profiles = agent
        .profiles()
        .filter((profile) => !wanted || isProfileNamed(profile, wanted))

      if (!profiles.length)
        throw new BrowserError('profile-offline', 'No matching Chrome profile is connected.')

      const listings = await Promise.all(
        profiles.map(async (profile) => ({
          profile,
          listing: await agent.hub.request(profile.key, 'tabs.list', {}, { signal: call.signal }),
        })),
      )
      const text = tabLines(listings, {
        query: stringArg(args, 'query') ?? '',
        limit: numberArg(args, 'limit', { min: 1, max: 200, fallback: 50 }),
        holderOf: (key) => {
          const holder = agent.sessions.holderOf(key)

          return holder ? (holder === session ? 'you' : 'another conversation') : null
        },
      })

      return new ToolOutput({ content: [{ type: 'text', text }] })
    },
  },
  {
    name: 'snapshot',
    description:
      'Accessibility snapshot of a tab as text: roles, names, states and element refs like [ref=e12]. Frames (iframes, including cross-origin ones: payment fields, embedded sign-ins, widgets) are shown under their iframe line marked [frame=f2], and their element refs carry the frame, like f2e7. A frame Chrome would not hand over is marked [unreadable]. Use the refs with click, type, fill, hover, scroll, select, upload, evaluate. A ref stays with its element until the page navigates, and is never given to another one. Looking at the same page again: pass since with the number of the last snapshot you still see in this conversation - the answer is only what changed, one line if nothing did, and it counts as a fresh snapshot. No such snapshot in sight (a new agent, an older part of the conversation was summarized) - leave since out and get the whole page.',
    access: 'read',
    inputSchema: schema({
      ...TAB_PROPERTY,
      since: {
        type: 'number',
        description:
          'Number of the snapshot to compare with, from its line "Snapshot 12". Only one whose text you can still see. Leave out for the whole page.',
      },
    }),
    run: async (args, agent, call) => {
      const page = await agent.page(agentCall(call), tabArg(args))
      const text = await snapshot(page, sinceArg(args))

      // Так модель прочла переписку: send сравнит с этим, что пришло после (ADR 0240).
      await rememberSeen(page)

      return new ToolOutput({ content: [{ type: 'text', text }] })
    },
  },
  {
    name: 'screenshot',
    description:
      'Screenshot of a tab: the visible part, at most 1280 px on the long side. Its pixels are the x,y of click, hover and scroll: read a point off the picture as it is, no conversion. area - a close-up of a part of it in full detail, when text there is too small to read. fullPage - the page from the top (very long pages are cut), up to 2000 px: for how the whole page looks, not for x,y. Use snapshot to find elements; a screenshot is for checking how the page looks.',
    access: 'read',
    inputSchema: schema({
      ...TAB_PROPERTY,
      fullPage: {
        type: 'boolean',
        description: 'The page from the top, not only the visible part.',
      },
      area: {
        type: 'array',
        items: { type: 'number' },
        minItems: 4,
        maxItems: 4,
        description:
          'Close-up: [left, top, right, bottom] in pixels of the screenshot of the visible part.',
      },
    }),
    run: async (args, agent, call) => {
      const page = await agent.page(agentCall(call), tabArg(args))
      const header = await pageHeader(page)

      try {
        const shot = await screenshot(page, shotArg(args))

        await rememberSeen(page)
        const lines = [header, shot.note, await scrollLine(page)].filter(Boolean)

        return new ToolOutput({
          content: [
            { type: 'image', data: shot.data, mimeType: shot.mimeType },
            { type: 'text', text: lines.join('\n') },
          ],
        })
      } catch (error) {
        // Chrome не рисует скрытую вкладку (фон, свёрнутое окно) - тогда хотя бы дерево. Другой
        // отказ - как есть: дерево упало бы тем же и спрятало бы причину.
        if (!(error instanceof BrowserError) || error.code !== 'not-painted') throw error

        const text = `Chrome did not paint this tab (${error.message}), so there is no picture. The snapshot instead:\n\n${await snapshot(page)}`

        return new ToolOutput({ content: [{ type: 'text', text }] })
      }
    },
  },
  {
    name: 'console',
    description:
      'Recent console messages of a tab (logs, warnings, errors, answered dialogs) since you started working in it. Long output keeps the newest messages.',
    access: 'read',
    inputSchema: schema({
      ...TAB_PROPERTY,
      limit: { type: 'number', description: 'How many last messages (default 50).' },
      onlyErrors: { type: 'boolean', description: 'Only errors.' },
    }),
    run: async (args, agent, call) => {
      const page = await agent.page(agentCall(call), tabArg(args))
      const text = formatConsole(
        page.tab.console,
        numberArg(args, 'limit', { min: 1, max: 200, fallback: 50 }),
        booleanArg(args, 'onlyErrors', false),
      )

      return new ToolOutput({ content: [{ type: 'text', text: text || '(no console messages)' }] })
    },
  },
]
