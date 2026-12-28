import type { ToolAccess, ConnectorKind } from '@shared/connectors'
import type { GoalOutbound } from '@shared/goals'

import type { StoredConnector } from './connector-store'
import { isToolEnabled } from './tool-access'

/** Вызов отправки людям, который поручение просит подтвердить: где, что и с чем. */
export type OutboundCall = {
  server: string
  tool: string
  /** Коннектор так, как его назвал человек: «Gmail · Work». */
  title: string
  args: Record<string, unknown>
}

/**
 * Правило отправки людям у поручений (ADR 0080). Ставят задания, когда поднимутся (коннекторы
 * поднимаются раньше), - до тех пор все разговоры обычные: отправка такая, как настроил человек.
 */
export type OutboundGate = {
  /** Правило разговора; null - не поручение. */
  outboundOf: (conversationId: string) => GoalOutbound | null
  /** Один вызов отправки - кнопкой человека в уведомлениях; нет ответа или отказ - false. */
  confirm: (conversationId: string, call: OutboundCall, signal: AbortSignal) => Promise<boolean>
}

/**
 * Отправка сообщения со сверкой прямо перед нажатием (ADR 0240): send у Browser и Computer Use.
 * Сверку держит сам инструмент, а правило «людям - только одобренный текст» - пояснение, поэтому
 * в обычном разговоре она открыта, пока человек не выключит её сам (ADR 0247): иначе модель
 * писала бы людям голым Enter, без сверки.
 */
export const CHECKED_SEND: Partial<Record<ConnectorKind, string>> = {
  browser: 'send',
  computer: 'send',
}

export const isCheckedSend = (kind: ConnectorKind, tool: string): boolean =>
  CHECKED_SEND[kind] === tool

/**
 * Загрузка проверенного файла в проекте с замком (ADR 0302): файл уже проверил другой ИИ, а окно
 * выбора файла закрыто, поэтому открыта, пока человек не выключит её сам. Без замка у Browser - обычная
 * отправка, выключенная по умолчанию.
 */
const CHECKED_FILES: Partial<Record<ConnectorKind, string>> = {
  browser: 'upload',
  computer: 'attach_file',
}

/** Инструменты, которые есть только в проекте с замком: в остальных им нечего делать. */
const GUARDED_ONLY: Partial<Record<ConnectorKind, readonly string[]>> = {
  computer: ['attach_file'],
  workstation: ['check_file', 'checked_files'],
}

/** Коннекторы, у которых замок меняет инструменты и пояснение. */
export const GUARDED_KINDS: ReadonlySet<ConnectorKind> = new Set([
  'browser',
  'computer',
  'workstation',
])

export const isGuardedOnly = (kind: ConnectorKind, tool: string): boolean =>
  GUARDED_ONLY[kind]?.includes(tool) ?? false

/**
 * Открыт ли инструмент разговору. Обычный разговор - как настроил человек (отправка выключена,
 * пока он не включит; отправка со сверкой - включена). Поручение со своим правилом: drafts -
 * отправки нет вовсе; confirm и free - отправка открыта (каждую по confirm подтверждает человек),
 * кроме выключенной им поштучно.
 */
export const toolOpenFor = (
  access: ToolAccess,
  override: boolean | undefined,
  outbound: GoalOutbound | null,
  checked = false,
): boolean => {
  if (!outbound && checked) return override ?? true

  if (!outbound || access !== 'outbound') return isToolEnabled(access, override)

  return outbound === 'drafts' ? false : (override ?? true)
}

/**
 * Открыт ли инструмент коннектора разговору: toolOpenFor с настройкой человека и видом отправки.
 * isGuarded - проект прикладывает только проверенные файлы (ADR 0302).
 */
export const isOpenFor = (
  connector: Pick<StoredConnector, 'kind' | 'toolOverrides'>,
  tool: { name: string; access: ToolAccess },
  outbound: GoalOutbound | null,
  isGuarded = false,
): boolean =>
  (isGuarded || !isGuardedOnly(connector.kind, tool.name)) &&
  toolOpenFor(
    tool.access,
    connector.toolOverrides[tool.name],
    outbound,
    isCheckedSend(connector.kind, tool.name) ||
      (isGuarded && CHECKED_FILES[connector.kind] === tool.name),
  )

/**
 * Обычные клик, Enter и submit в поле сообщения отказывают (ADR 0240) только у поручения, где
 * отправку держит IDE, а не человек в чате: drafts и confirm (ADR 0247). В чате, у задания и
 * сценария, у поручения «само» правило держит пояснение: ИИ писать можно, людям - одобренный текст.
 */
export const guardsSends = (outbound: GoalOutbound | null | undefined): boolean =>
  outbound === 'drafts' || outbound === 'confirm'

/** Ответ модели на отправку у поручения «только черновики». */
export const DRAFTS_ONLY_TEXT =
  'This goal may not send anything to other people. Prepare a draft and notify the user to send it.'

/** Ответ модели, когда человек не подтвердил отправку. */
export const REFUSED_TEXT =
  'The user did not confirm this message, so it was not sent. Ask them what to change, or try another way.'

/** Строка пояснения коннектора для поручения с открытой отправкой. */
export const CONFIRM_NOTE =
  'Every message to other people waits for the user to confirm it in Agentic Workstation before it goes.'
