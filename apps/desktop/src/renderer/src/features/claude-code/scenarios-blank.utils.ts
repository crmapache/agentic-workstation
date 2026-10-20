import type {
  CardSlot,
  Scenario,
  StageEach,
  ScenarioCard,
  ScenarioInput,
  ScenarioScope,
  ScenarioStage,
} from '@shared/claude-scenarios'

/** Пустые части сценария для редактора (blank.ts в ACC): свои id - имена файла и ключи шагов. */

const freshId = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

export const blankCard = (): ScenarioCard => ({
  id: freshId(),
  title: '',
  prompt: '',
  slots: [],
  dod: '',
  after: '',
  model: '',
  effort: '',
  permissionMode: '',
})

export const blankSlot = (): CardSlot => ({ id: freshId(), name: '', description: '' })

export const blankInput = (): ScenarioInput => ({
  id: freshId(),
  name: '',
  label: '',
  placeholder: '',
  required: false,
})

/** Имя пункта этапа «по пункту» по умолчанию - в промптах `[[item]]`. */
export const ITEM_NAME = 'item'

export const blankEach = (): StageEach => ({ name: ITEM_NAME, description: '' })

export const blankStage = (title: string): ScenarioStage => ({
  id: freshId(),
  title,
  repeat: 1,
  untilDone: false,
  cards: [blankCard()],
})

/** Пустой сценарий «соберу сам»: один этап с одной карточкой. */
export const blankScenario = (
  name: string,
  stageTitle: string,
  scope: ScenarioScope,
): Scenario => ({
  version: 1,
  id: '',
  name,
  createdAt: 0,
  updatedAt: 0,
  inputs: [],
  head: {
    briefing: '',
    model: '',
    effort: '',
    permissionMode: 'default',
    onQuestion: 'head',
    retries: 2,
    onGiveUp: 'stop',
  },
  stages: [blankStage(stageTitle)],
  scope,
})
