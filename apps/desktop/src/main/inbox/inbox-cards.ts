import { artifactIdOf, ARTIFACT_LINK } from '@shared/artifact-link'
import { cardIdOf, cardNumberIn, TRACKER_CARD_LINK } from '@shared/tracker-link'

import type { WorkstationPorts } from '../workstation/workstation-link'
import { placeOfPath } from '../connectors/kinds/workstation/tracker-args'

/**
 * Карточки трекера из уведомлений (ADR 0243): кнопка open со ссылкой `aw://tracker/card/<id>` или
 * номером `#412` открывает окно карточки, кнопка run отправляет карточку в очередь её сценария.
 * Карточка ищется через `pathsOf` - доску проекту, у которого её не было, ни одна кнопка не
 * заводит.
 */

/** Где окну открыть карточку: проект IDE, проект трекера (вкладка доски) и сама карточка. */
export type CardReveal = { projectPath: string; trackerProjectId: string; cardId: string }

export type InboxCards = {
  /** id карточки на доске проекта по ссылке, номеру или id; null - там такой нет. */
  idIn: (reference: string, projectPath: string) => string | null
  /** Карточка по ссылке или номеру; null - её нет на досках этой машины. */
  find: (reference: string, projectPath: string) => Promise<CardReveal | null>
  /** Открыть окно карточки: проект встаёт вкладкой, вид - трекер. */
  reveal: (card: CardReveal) => Promise<void>
  /** Карточку - в новую очередь её сценария; true - ушла, строка - код отказа трекера. */
  send: (cardId: string, projectPath: string) => Promise<true | string>
  /** Открыть артефакт на его виде (ADR 0278); false - его больше нет. */
  openArtifact: (reference: string) => boolean
}

/** Ссылка на артефакт в кнопке open: `aw://artifact/<id>`. */
export const isArtifactReference = (value: string): boolean =>
  value.trim().startsWith(ARTIFACT_LINK)

/** Ссылка на карточку в кнопке open: `aw://tracker/card/<id>` или номер `#412`. */
export const isCardReference = (value: string): boolean =>
  value.trim().startsWith(TRACKER_CARD_LINK) || /^#\d{1,9}$/.test(value.trim())

export const inboxCards = (
  ports: Pick<WorkstationPorts, 'projects' | 'tracker' | 'artifacts'>,
  show: (card: CardReveal) => void,
  showArtifact: (id: string) => void,
): InboxCards => {
  const idOf = (reference: string): string | null => {
    const number = cardNumberIn(reference)

    return number === null ? cardIdOf(reference) || null : ports.tracker.cardByNumber(number)
  }

  /** Проект карточки: проект уведомления, если доска его, иначе первый, на чьей она доске. */
  const pathOf = (cardId: string, projectPath: string): string | null => {
    const paths = ports.tracker.pathsOf(cardId)

    return paths.includes(projectPath) ? projectPath : (paths[0] ?? null)
  }

  const find = async (reference: string, projectPath: string): Promise<CardReveal | null> => {
    const cardId = idOf(reference)
    const path = cardId ? pathOf(cardId, projectPath) : null

    if (!cardId || !path) return null

    const board = await ports.tracker.board(placeOfPath(path, ports))
    const project = board.projects.find((one) =>
      one.flows.some((flow) =>
        flow.groups.some((group) => group.tasks.some((card) => card.id === cardId)),
      ),
    )

    return project ? { projectPath: path, trackerProjectId: project.id, cardId } : null
  }

  return {
    idIn: (reference, projectPath) => {
      const cardId = idOf(reference)

      return cardId && ports.tracker.pathsOf(cardId).includes(projectPath) ? cardId : null
    },
    find,
    openArtifact: (reference) => {
      const id = artifactIdOf(reference)
      const isHere = ports.artifacts().has(id)

      if (isHere) showArtifact(id)

      return isHere
    },
    reveal: async (card) => {
      await ports.projects.open(card.projectPath)
      show(card)
    },
    send: async (cardId, projectPath) => {
      const path = pathOf(cardId, projectPath)

      if (!path) return 'cardGone'

      const outcome = await ports.tracker.send(placeOfPath(path, ports), {
        source: { kind: 'card', cardId },
        target: { kind: 'new', worktree: false },
      })

      return outcome.ok ? true : outcome.code
    },
  }
}
