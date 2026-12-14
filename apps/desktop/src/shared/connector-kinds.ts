import type { ConnectorKind } from './connectors'
import { CONNECTOR_KINDS } from './connectors'

/** Что вид коннектора есть сам по себе - его признаки, одинаковые для окна и главного процесса. */
type KindTraits = {
  /**
   * Есть всегда: IDE заводит его сама, удалить и добавить второй нельзя. Уведомления IDE
   * (ADR 0069) - чем разговор зовёт человека; Agentic Workstation (ADR 0090) - чем он управляет
   * самой IDE; Vault (ADR 0168) - секреты, которые ИИ подставляет, не видя.
   */
  builtIn: boolean
  /**
   * В IDE только один такой: мост в Chrome, мышь и показ у машины одни (ADR 0040, 0057, 0134).
   * Добавленный уходит из каталога, имя сервера у него постоянное (ADR 0176).
   */
  onePerIde: boolean
  /**
   * Свои инструменты IDE поверх её же частей: входа и раздела подключения (адрес, команда, вход)
   * у них нет и не бывает.
   */
  ideOwn: boolean
}

/**
 * Признаки каждого вида - одной исчерпывающей таблицей (как реестр провайдеров, ADR 0093): новый
 * вид не соберётся, пока не вписан сюда, а списки и проверки ниже выводятся из неё.
 */
export const KIND_TRAITS = {
  gmail: { builtIn: false, onePerIde: false, ideOwn: false },
  calendar: { builtIn: false, onePerIde: false, ideOwn: false },
  notion: { builtIn: false, onePerIde: false, ideOwn: false },
  slack: { builtIn: false, onePerIde: false, ideOwn: false },
  atlassian: { builtIn: false, onePerIde: false, ideOwn: false },
  todoist: { builtIn: false, onePerIde: false, ideOwn: false },
  playwright: { builtIn: false, onePerIde: false, ideOwn: false },
  browser: { builtIn: false, onePerIde: true, ideOwn: true },
  computer: { builtIn: false, onePerIde: true, ideOwn: true },
  walkthrough: { builtIn: false, onePerIde: true, ideOwn: true },
  notifications: { builtIn: true, onePerIde: false, ideOwn: true },
  workstation: { builtIn: true, onePerIde: false, ideOwn: true },
  vault: { builtIn: true, onePerIde: false, ideOwn: true },
  mcp: { builtIn: false, onePerIde: false, ideOwn: false },
  command: { builtIn: false, onePerIde: false, ideOwn: false },
  http: { builtIn: false, onePerIde: false, ideOwn: false },
} as const satisfies Record<ConnectorKind, KindTraits>

type Traits = typeof KIND_TRAITS

/** Виды, у которых признак есть, - типом: сужение по нему проверяет компилятор. */
type KindsWith<Trait extends keyof KindTraits> = {
  [Kind in ConnectorKind]: Traits[Kind][Trait] extends true ? Kind : never
}[ConnectorKind]

export type BuiltInKind = KindsWith<'builtIn'>
export type OnePerIdeKind = KindsWith<'onePerIde'>
export type IdeOwnKind = KindsWith<'ideOwn'>

const kindsWith = <Trait extends keyof KindTraits>(trait: Trait) =>
  CONNECTOR_KINDS.filter((kind): kind is KindsWith<Trait> => KIND_TRAITS[kind][trait])

/** Встроенные: IDE заводит их сама, в каталоге нового их нет. */
export const BUILT_IN_KINDS: readonly BuiltInKind[] = kindsWith('builtIn')

export const isBuiltInKind = (kind: ConnectorKind): kind is BuiltInKind => KIND_TRAITS[kind].builtIn

export const isOnePerIdeKind = (kind: ConnectorKind): kind is OnePerIdeKind =>
  KIND_TRAITS[kind].onePerIde

/** Свои инструменты IDE: ни входа, ни раздела подключения. */
export const isIdeOwnKind = (kind: ConnectorKind): kind is IdeOwnKind => KIND_TRAITS[kind].ideOwn
