import { hashOf } from './harness-files'
import type { ScannedItem } from './harness-scan'

/** Скрипт хуков проекта и элемент, чья карточка его описывает. */
export type HookScriptItem = {
  command: string
  item: ScannedItem
  /** Элемента нет в списке вида: он собран из нескольких хуков ради одной карточки. */
  isShared: boolean
}

/**
 * Один элемент на несколько хуков с общей командой. У каждого хука карточка своя и говорит о своём
 * событии, а строке настройки нужно, что скрипт делает вообще (ADR 0320).
 */
const sharedItem = (command: string, first: ScannedItem, hooks: readonly ScannedItem[]) => {
  const places = hooks.flatMap(({ hook }) =>
    hook ? [`- ${hook.event} for ${hook.matcher || '(any)'}`] : [],
  )
  const content = [
    'One script behind several hooks. Describe what the script is for as a whole, not one event.',
    'Runs on:',
    ...places,
    `Command: ${command}`,
    '',
    first.hookScript ?? '',
  ].join('\n')
  const events = [...new Set(hooks.flatMap(({ hook }) => (hook ? [hook.event] : [])))]
  const item: ScannedItem = {
    ...first,
    id: hashOf('hook-script', first.group ?? '', command),
    trigger: { type: 'event', event: events.join(', '), matcher: '' },
    content,
    hash: hashOf('hook-script', content),
  }

  return item
}

/** Скрипты хуков Codex проекта, по одному на команду, в порядке скана. */
export const codexHookScripts = (items: readonly ScannedItem[]): HookScriptItem[] => {
  const byCommand = new Map<string, ScannedItem[]>()

  for (const item of items) {
    if (item.provider !== 'codex' || item.level !== 'project' || !item.hook) continue

    const { command } = item.hook

    byCommand.set(command, [...(byCommand.get(command) ?? []), item])
  }

  return [...byCommand].flatMap(([command, hooks]): HookScriptItem[] => {
    const [first, ...rest] = hooks

    if (!first) return []

    return rest.length
      ? [{ command, item: sharedItem(command, first, hooks), isShared: true }]
      : [{ command, item: first, isShared: false }]
  })
}
