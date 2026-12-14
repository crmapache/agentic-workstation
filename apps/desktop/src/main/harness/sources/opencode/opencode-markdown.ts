import { join, dirname, basename } from 'node:path'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { realOf, filesIn, readText } from '../../scan/harness-files'
import { metaFlag, metaText, tokensOf, firstLineOf } from '../../scan/harness-markdown'
import { markdownFiles } from '../../scan/markdown-files'
import { skillItems } from '../../scan/skill-items'

/**
 * Папка настроек OpenCode одного уровня: глобальная (у IDE - своя, `$XDG_CONFIG_HOME/opencode`),
 * человека (`~/.config/opencode`, в IDE не читается) или `.opencode` проекта.
 */
export type OpenCodeShelf = {
  level: HarnessLevel
  dir: string
  label: string
  inactive: HarnessInactive | null
}

/** Режим агента: главный (переключается человеком), субагент (зовёт модель) или оба. */
const MODES = ['primary', 'subagent', 'all'] as const

type Mode = (typeof MODES)[number]

const modeOf = (meta: Record<string, unknown>, fallback: Mode): Mode =>
  MODES.find((mode) => mode === metaText(meta, 'mode')) ?? fallback

/**
 * Агенты: `{agent,agents}/**\/*.md` (по умолчанию `all`) и `{mode,modes}/*.md` (главные), имя -
 * путь без `.md`. Субагента модель зовёт сама; главного выбирают переключателем агентов, а
 * панель IDE ставит агента сама по режиму (build или plan) - свой главный агент в IDE не выбрать.
 */
export const agentItems = async (shelf: OpenCodeShelf): Promise<FoundItem[]> => {
  const folders = [
    ...['agent', 'agents'].map((name) => ({ name, depth: 3, fallback: 'all' as const })),
    ...['mode', 'modes'].map((name) => ({ name, depth: 0, fallback: 'primary' as const })),
  ]
  const lists = await Promise.all(
    folders.map(async (folder) =>
      (await markdownFiles(join(shelf.dir, folder.name), folder.depth)).map((agent) => {
        const mode = modeOf(agent.meta, folder.fallback)
        const description = metaText(agent.meta, 'description')
        const model = mode !== 'primary'
        const off = metaFlag(agent.meta, 'disable') === true

        return foundItem({
          provider: 'opencode',
          level: shelf.level,
          kind: 'agent',
          name: agent.stem,
          group: `${shelf.label}/${folder.name}`,
          file: agent.file,
          realFile: agent.realFile,
          trigger: { type: 'invoke', command: null, model },
          rawDescription: description,
          startTokens: model && !off ? tokensOf(`${agent.stem} ${description}`) : 0,
          inactive:
            shelf.inactive ??
            (off ? { reason: 'disabled' } : model ? null : { reason: 'ide-unsupported' }),
          notes: description ? [] : [{ type: 'no-description' }],
          content: `OpenCode agent "${agent.stem}" (mode ${mode})\n\n${agent.text}`,
          slot: `agent:${agent.stem}`,
        })
      }),
    ),
  )

  return lists.flat()
}

/** Команды: `{command,commands}/**\/*.md`, имя - `/путь`; зовёт только человек. */
export const commandItems = async (shelf: OpenCodeShelf): Promise<FoundItem[]> => {
  const lists = await Promise.all(
    ['command', 'commands'].map(async (folder) =>
      (await markdownFiles(join(shelf.dir, folder), 3)).map((command) =>
        foundItem({
          provider: 'opencode',
          level: shelf.level,
          kind: 'command',
          name: `/${command.stem}`,
          group: `${shelf.label}/${folder}`,
          file: command.file,
          realFile: command.realFile,
          trigger: { type: 'invoke', command: `/${command.stem}`, model: false },
          rawDescription: metaText(command.meta, 'description') || firstLineOf(command.body),
          inactive: shelf.inactive,
          content: command.text,
          slot: `command:${command.stem}`,
        }),
      ),
    ),
  )

  return lists.flat()
}

/** Первая строка комментария в начале модуля - описание плагина, пока ИИ не написал своё. */
const leadingComment = (text: string): string =>
  (
    text
      .split(/\r?\n/)
      .slice(0, 20)
      .map((line) => /^\s*(?:\/\/+|\/\*+|\*)\s*(.*?)\s*(?:\*\/)?$/.exec(line)?.[1] ?? '')
      .find(Boolean) ?? ''
  ).slice(0, 240)

/**
 * Плагины-файлы - механизм хуков OpenCode: `.ts` и `.js` на верхнем уровне `plugin/` и
 * `plugins/`. Какие события плагин слушает, без запуска не узнать - это скажет карточка ИИ.
 */
export const pluginFileItems = async (shelf: OpenCodeShelf): Promise<FoundItem[]> => {
  const lists = await Promise.all(
    ['plugin', 'plugins'].map(async (folder) => {
      const dir = join(shelf.dir, folder)
      const files = [...(await filesIn(dir, '.ts', 0)), ...(await filesIn(dir, '.js', 0))]
      const items = await Promise.all(
        files.map(async (name) => {
          const file = join(dir, name)
          const text = (await readText(file)) ?? ''

          return foundItem({
            provider: 'opencode',
            level: shelf.level,
            kind: 'plugin',
            name,
            group: `${shelf.label}/${folder}`,
            file,
            realFile: await realOf(file),
            trigger: { type: 'settings' },
            rawDescription: leadingComment(text),
            inactive: shelf.inactive,
            content: `OpenCode plugin file ${name} (its hooks run on OpenCode events)\n\n${text}`,
          })
        }),
      )

      return items
    }),
  )

  return lists.flat()
}

/** Модель скилл не возьмёт: без описания он не в списке, или он выключен из автовызова. */
const modelInvokes = (meta: Record<string, unknown>): boolean => {
  const nested = meta['metadata']
  const noAuto = isRecord(nested) && metaFlag(nested, 'opencode/autoinvoke') === false

  return (
    metaText(meta, 'description') !== '' &&
    !noAuto &&
    metaFlag(meta, 'disable-model-invocation') !== true
  )
}

/** Имя скилла у OpenCode - папка (у скилла одним файлом - имя файла), а не поле name. */
const skillIdOf = (file: string): string =>
  basename(file) === 'SKILL.md' ? basename(dirname(file)) : basename(file, '.md')

/** Папка скиллов одного уровня: человек зовёт скилл `@имя`. */
export const openCodeSkills = async (
  level: HarnessLevel,
  dir: string,
  group: string,
  inactive: HarnessInactive | null,
): Promise<FoundItem[]> => {
  const items = await skillItems({
    provider: 'opencode',
    level,
    dir,
    group,
    commandOf: (name) => `@${name}`,
    modelInvokes,
    flat: true,
    inactive,
  })

  return items.map((item) => {
    const id = skillIdOf(item.file ?? '')

    return {
      ...item,
      name: id,
      slot: `skill:${id}`,
      trigger:
        item.trigger.type === 'invoke' ? { ...item.trigger, command: `@${id}` } : item.trigger,
    }
  })
}
