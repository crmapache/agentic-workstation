import type { CapsuleView } from '@shared/computer'

import type { DeskWire, ComputerWire } from '@agentic-workstation/remote-protocol/desk-wire-types'

import type { DeskPort } from './desk-ports'

/** Длиннее фраза модели в строке капсулы на телефоне не нужна: строка одна. */
export const SAID_ON_PHONE = 200

const cut = (text: string): string =>
  text.length > SAID_ON_PHONE ? `${text.slice(0, SAID_ON_PHONE - 1)}…` : text

/**
 * Капсула Computer Use телефону (ADR 0259): чья работа, состояние и строка о шаге - словами модели
 * (её намерение или последняя фраза). Шаг без слов телефон называет состоянием: имена действий
 * руки - слова окна, на проводе их нет. Просит экран (ADR 0322) - asking и зачем.
 */
export const computerWire = (
  view: CapsuleView | null,
  holding: string | null,
): ComputerWire | null => {
  if (!view) return null

  const { owner, permit } = view
  const activity = permit ? permit.step : view.activity
  const said = activity && activity.kind !== 'action' ? activity.text : ''

  return {
    state: permit ? 'asking' : view.state,
    provider: owner?.provider ?? null,
    project: owner ? (owner.project.home ? '' : owner.project.name) : '',
    said: cut(said.replace(/\s+/g, ' ').trim()),
    inCall: view.call !== null,
    conversationId: holding,
  }
}

/** Стол в списке машины; пока задания, хранилище и Computer Use не поднялись - поля нет. */
export const deskWire = (port: DeskPort | undefined): DeskWire | null => {
  const sources = port?.sources

  return port && sources
    ? {
        tasks: port.tasks,
        vault: port.vault,
        computer: computerWire(sources.computer.view(), sources.computer.holding()),
      }
    : null
}
