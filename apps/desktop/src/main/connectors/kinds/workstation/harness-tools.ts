import type { HarnessItem } from '@shared/harness'
import { HARNESS_KINDS } from '@shared/harness'
import type { ProjectHarnessView } from '@shared/project-harness'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { HarnessPort, WorkstationPorts } from '../../../workstation/workstation-link'
import { triggerWords } from '../../../harness/cards/card-prompt'
import { oneOfArg, projectOf, PROJECT_ARG, providerArg } from './workstation-args'

/** Больше элементов модель за раз не получает: сузить - провайдером, видом или словом. */
const ITEMS_MAX = 150

/** Суть в ответе: карточке хватает двух фраз. */
const SUMMARY_MAX = 280

const harnessOf = (ports: WorkstationPorts): HarnessPort => {
  const harness = ports.harness()

  if (!harness) throw new ArgumentError('The IDE is starting or closing. Try again in a moment.')

  return harness
}

/** Настройка «только проектный харнес» (ADR 0319) для ИИ: видеть можно, менять - только человеку. */
const onlyView = (only: ProjectHarnessView | null) => ({
  projectHarnessOnly: only?.isOn ?? false,
  ...(only?.isBroken && {
    projectHarnessProblem: 'the IDE cannot read this setting, so AI runs do not start anywhere',
  }),
  ...(only && {
    harnessFile: {
      missing: 'there is no HARNESS.md',
      new: 'the person has not approved HARNESS.md yet',
      approved: 'HARNESS.md is the version the person approved',
      changed: 'HARNESS.md changed after the person approved it',
    }[only.file.status],
  }),
})

/** Элемент словами модели: что это, где, когда срабатывает и работает ли в разговорах IDE. */
const itemView = (item: HarnessItem) => ({
  provider: item.provider,
  level: item.level,
  kind: item.kind,
  name: item.name,
  ...(item.card && { title: item.card.title }),
  summary: (item.card?.summary ?? item.rawDescription).slice(0, SUMMARY_MAX),
  when: triggerWords(item.trigger),
  ...(item.file && { file: item.file }),
  ...(item.inactive && { notActiveInIde: item.inactive.reason }),
  ...(item.notes.length > 0 && { notes: item.notes.map((note) => note.type) }),
})

const matches = (item: HarnessItem, needle: string) =>
  [item.name, item.card?.title, item.card?.summary, item.rawDescription, item.group]
    .join('\n')
    .toLowerCase()
    .includes(needle)

/**
 * Харнесс проекта для ИИ в разговоре (ADR 0185): ответ на «какие у меня скиллы про X» - по тем
 * же карточкам, что на виде Harness, а не перебором папок. Ступень `read`: только читает.
 */
export const HARNESS_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'list_harness',
    description:
      "The harness of AI providers in a project, as on the IDE's Harness view: instructions, rules, memory, skills, commands, agents, hooks, MCP servers, plugins and permissions, with the level they come from (builtin, policy, user, plugin, ide, project, folder), when each one fires, a short summary and whether it works in IDE chats (notActiveInIde: why not). Use it to answer what the person has set up, before reading their config folders. projectHarnessOnly: in this project every AI run works without the person's own setup, and items off for that reason say project-only or provider-off; only the person turns it on or off and approves HARNESS.md, in the Harness view.",
    access: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        provider: {
          type: 'string',
          enum: ['claude', 'codex', 'antigravity', 'kimi', 'opencode'],
          description: 'Only this provider. Default: all.',
        },
        kind: { type: 'string', enum: [...HARNESS_KINDS], description: 'Only this kind.' },
        query: { type: 'string', description: 'Only items whose name or summary has these words.' },
      },
    },
    run: async (args, ports, call) => {
      const project = projectOf(args, call, ports.projects)
      const provider = providerArg(args)
      const kind = args['kind'] === undefined ? undefined : oneOfArg(args, 'kind', HARNESS_KINDS)
      const needle = (stringArg(args, 'query') ?? '').trim().toLowerCase()
      const state = await harnessOf(ports).state(project)
      const items = state.items.filter(
        (item) =>
          (!provider || item.provider === provider) &&
          (!kind || item.kind === kind) &&
          (!needle || matches(item, needle)),
      )

      return {
        project,
        ...onlyView(state.only),
        total: items.length,
        ...(items.length > ITEMS_MAX && {
          note: `Showing the first ${ITEMS_MAX}: narrow it with provider, kind or query.`,
        }),
        cardsWaitingForSync: state.pending.added + state.pending.changed,
        items: items.slice(0, ITEMS_MAX).map(itemView),
      }
    },
  },
]
