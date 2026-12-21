import { z } from 'zod'

import {
  ID,
  TEXT,
  FILES,
  MODEL,
  QUERY,
  IMAGES,
  EFFORTS,
  ITEM_ID,
  TASK_ID,
  PROVIDER,
  MESSAGE_ID,
  REQUEST_ID,
  SESSION_ID,
  PROJECT_KEY,
  CONVERSATION_ID,
  PERMISSION_MODES,
} from './command-fields'

/** Сообщение в очереди разговора - UUID, который дала ему IDE. */
const QUEUED_ID = z.string().regex(/^[A-Za-z0-9-]{1,80}$/)

/** Самый длинный вопрос сбоку: тот же потолок, что у окна IDE (ASIDE_TEXT_LIMIT). */
export const MAX_ASIDE_CHARS = 20_000

const DECISION = z.discriminatedUnion('kind', [
  /**
   * always - «разрешать и дальше» (ADR 0259): правилом в настройках проекта или режимом разговора,
   * смотря что предложил CLI (PendingWire.alwaysKind). Нет поля - один раз.
   */
  z.object({
    kind: z.literal('permission'),
    allow: z.boolean(),
    always: z.boolean().optional(),
    message: TEXT.optional(),
  }),
  z.object({
    kind: z.literal('question'),
    answers: z.record(z.string().max(2000), z.string().max(10_000)),
  }),
  z.object({ kind: z.literal('plan'), approve: z.boolean(), feedback: TEXT.optional() }),
])

/**
 * Разговоры провайдера с телефона. Всё здесь - не шире `conversation.send`, открытого с первого
 * дня: сообщение агенту, у которого шелл на машине, - самая широкая дверь канала. Очередь - то
 * же сообщение, сказанное позже; вопрос сбоку - вопрос без инструментов и без записи в
 * транскрипт; откат - то, что меняет и сообщение, а код откатывается только тот, что писали
 * инструменты агента. Режим разговора - любой из тех, что окно IDE даёт этому разговору (ADR
 * 0076): на каждый вопрос разрешения телефон и так отвечает сам, а недоступный у окна режим
 * (bypass под запретом настроек, auto, от которого CLI отказался) IDE отказывает и телефону.
 *
 * Ответ на вопрос несёт его опознание (requestId вопроса CLI): ответ на снятый или сменившийся
 * вопрос IDE отказывает (questionGone), а не кладёт на следующий.
 */
export const CONVERSATION_ARGS = {
  'conversation.send': z.object({
    conversationId: CONVERSATION_ID,
    text: TEXT,
    images: IMAGES,
    files: FILES,
  }),
  /** Отложить до конца хода; разговор свободен - уходит сразу, ждать нечего. */
  'conversation.enqueue': z.object({
    conversationId: CONVERSATION_ID,
    text: TEXT,
    images: IMAGES,
    files: FILES,
  }),
  'conversation.unqueue': z.object({ conversationId: CONVERSATION_ID, queuedId: QUEUED_ID }),
  /** Переставить отложенное на место toIndex (как перетаскивание в окне IDE). */
  'conversation.moveQueued': z.object({
    conversationId: CONVERSATION_ID,
    queuedId: QUEUED_ID,
    toIndex: z.int().min(0).max(100),
  }),
  /** Отложенное - сейчас: во время хода модель прочтёт его на следующем шаге. */
  'conversation.sendQueued': z.object({ conversationId: CONVERSATION_ID, queuedId: QUEUED_ID }),
  'conversation.respond': z.object({
    conversationId: CONVERSATION_ID,
    requestId: REQUEST_ID,
    decision: DECISION,
  }),
  /** Закрыть вопрос с вариантами, не ответив (как «Dismiss» у карточки панели). */
  'conversation.dismiss': z.object({ conversationId: CONVERSATION_ID, requestId: REQUEST_ID }),
  'conversation.interrupt': z.object({ conversationId: CONVERSATION_ID }),
  /** CLI не ответил на остановку - погасить его процесс (телефон спрашивает «точно?»). */
  'conversation.forceStop': z.object({ conversationId: CONVERSATION_ID }),
  /**
   * Удалить разговор насовсем (ADR 0155, телефон спрашивает «точно?»): вкладка уходит, процесс
   * гаснет, сессия стирается с диска у провайдера и из записей IDE. Закрыть без удаления
   * телефону по-прежнему нельзя (`conversation.close`, ADR 0041). Итог - `{ complete }`: false -
   * что-то осталось на диске, разговор виден в истории.
   */
  'conversation.delete': z.object({ conversationId: CONVERSATION_ID }),
  /**
   * Удалить прошлый разговор прямо из истории открытого проекта (ADR 0155): только тот, что в ней
   * и есть; открыт вкладкой - уходит и вкладка. Итог - `{ complete }`, как у `conversation.delete`.
   */
  'conversation.deleteHistory': z.object({
    projectKey: PROJECT_KEY,
    provider: PROVIDER,
    sessionId: SESSION_ID,
  }),
  /** Остановить одну задачу разговора - субагента или фоновую команду, не трогая ход. */
  'conversation.stopTask': z.object({ conversationId: CONVERSATION_ID, taskId: TASK_ID }),
  /** «Don't continue»: панель не скажет своих слов после лимита, очередь уйдёт в свой срок. */
  'conversation.cancelCarryOn': z.object({ conversationId: CONVERSATION_ID }),
  /**
   * Новый разговор. Чего нет (модель, усилие, режим, быстрый режим) - как у новой вкладки окна
   * этого провайдера: закреплённое в его Settings → New chats, иначе как у выбранной вкладки
   * проекта. IDE до 0.1.36 без режима начинала в default; fast - с пресета (ADR 0248), провайдер
   * без быстрого режима его не берёт.
   */
  'conversation.new': z.object({
    projectKey: PROJECT_KEY,
    provider: PROVIDER,
    model: MODEL.optional(),
    effort: z.enum(EFFORTS).nullable().optional(),
    permissionMode: z.enum(PERMISSION_MODES).optional(),
    fast: z.boolean().optional(),
  }),
  /**
   * Закрыть вкладку, как крестик окна (ADR 0259): процесс гаснет, разговор остаётся в истории и в
   * «Recently closed» окна. Удаление насовсем - conversation.delete.
   */
  'conversation.close': z.object({ conversationId: CONVERSATION_ID }),
  /**
   * Форк в новой вкладке (ADR 0259): весь разговор на сейчас или до сообщения человека
   * beforeMessageId. Итог - id новой вкладки.
   */
  'conversation.fork': z.object({
    conversationId: CONVERSATION_ID,
    beforeMessageId: MESSAGE_ID.nullable(),
  }),
  /** Закрепить вкладку с её группой форков или открепить (ADR 0259). */
  'conversation.pin': z.object({ conversationId: CONVERSATION_ID, pinned: z.boolean() }),
  'conversation.rename': z.object({
    conversationId: CONVERSATION_ID,
    title: z.string().trim().min(1).max(100),
  }),
  'conversation.setModel': z.object({ conversationId: CONVERSATION_ID, model: MODEL }),
  'conversation.setEffort': z.object({
    conversationId: CONVERSATION_ID,
    effort: z.enum(EFFORTS).nullable(),
  }),
  /** Быстрый режим этого разговора: просьба CLI, настроек машины не пишет. */
  'conversation.setFast': z.object({ conversationId: CONVERSATION_ID, fast: z.boolean() }),
  /** Режим разрешений этого разговора, как меню MODE окна; настроек машины не пишет. */
  'conversation.setMode': z.object({
    conversationId: CONVERSATION_ID,
    mode: z.enum(PERMISSION_MODES),
  }),
  /**
   * Вопрос сбоку (/btw): askId называет телефон, по нему же отмена. Итог команды - ответ,
   * когда он пришёл (до 11 минут): он уходит только спросившему телефону.
   */
  'conversation.aside': z.object({
    conversationId: CONVERSATION_ID,
    askId: ID,
    question: z.string().trim().min(1).max(MAX_ASIDE_CHARS),
  }),
  'conversation.asideCancel': z.object({ conversationId: CONVERSATION_ID, askId: ID }),
  /** История проекта: открытого или недавнего (список - чтение, открыть - только в открытом). */
  'conversation.history': z.object({ projectKey: PROJECT_KEY, provider: PROVIDER }),
  'conversation.openHistory': z.object({
    projectKey: PROJECT_KEY,
    provider: PROVIDER,
    sessionId: SESSION_ID,
  }),
  'conversation.earlier': z.object({ conversationId: CONVERSATION_ID, before: ITEM_ID }),
  'conversation.image': z.object({
    conversationId: CONVERSATION_ID,
    messageId: ITEM_ID,
    index: z.int().min(0).max(99),
  }),
  /**
   * Каталог «/» разговора - подсказка над полем, как у поля окна: команды и скиллы, которые
   * выполнит CLI этого разговора (свои, проекта, с диска). Только чтение.
   */
  'conversation.commands': z.object({ conversationId: CONVERSATION_ID }),
  /** Поиск по разговорам открытого проекта - индексом IDE, ответ кусками в один кадр. */
  'conversation.search': z.object({ projectKey: PROJECT_KEY, query: QUERY }),
  /**
   * Описанный поиск - модели (`claude -p` только с Grep, Read, Glob в папке разговоров текстом).
   * runId называет телефон: по нему отмена. Итог - когда модель кончила (до пары минут).
   */
  'conversation.searchAi': z.object({
    projectKey: PROJECT_KEY,
    runId: ID,
    query: z.string().trim().min(1).max(4_000),
  }),
  'conversation.searchCancel': z.object({ runId: ID }),
  /** Какие файлы вернёт откат кода к сообщению (ничего не меняет). */
  'conversation.rewindPreview': z.object({
    conversationId: CONVERSATION_ID,
    messageId: MESSAGE_ID,
  }),
  /**
   * Что сделал агент флота workflow - его разговор с диска: задание, шаги, ответ, как окно агента
   * в панели IDE. Только чтение. fleetAgentId - имя транскрипта агента из отчёта флота
   * (agent-<id>.jsonl), его IDE ищет только в папке этого разговора и его источника форка.
   */
  'conversation.readFleetAgent': z.object({
    conversationId: CONVERSATION_ID,
    fleetAgentId: TASK_ID,
  }),
  'conversation.rewind': z.object({
    conversationId: CONVERSATION_ID,
    messageId: MESSAGE_ID,
    scope: z.enum(['conversation', 'code', 'both']),
  }),
} as const

/**
 * Сколько раз в минуту. Ответ на разрешение - обычное утро, пять сообщений за десять секунд -
 * не человек печатает. Поиск модели и откат - дорогие и редкие.
 */
export const CONVERSATION_LIMITS: Readonly<Record<keyof typeof CONVERSATION_ARGS, number>> = {
  'conversation.send': 10,
  'conversation.enqueue': 10,
  'conversation.unqueue': 30,
  'conversation.moveQueued': 30,
  'conversation.sendQueued': 20,
  'conversation.respond': 40,
  'conversation.dismiss': 40,
  'conversation.interrupt': 20,
  'conversation.forceStop': 5,
  'conversation.delete': 5,
  'conversation.deleteHistory': 5,
  'conversation.stopTask': 20,
  'conversation.cancelCarryOn': 10,
  'conversation.new': 10,
  'conversation.close': 10,
  'conversation.fork': 10,
  'conversation.pin': 20,
  'conversation.rename': 20,
  'conversation.setModel': 20,
  'conversation.setEffort': 20,
  'conversation.setFast': 20,
  'conversation.setMode': 20,
  'conversation.aside': 10,
  'conversation.asideCancel': 20,
  'conversation.history': 20,
  'conversation.openHistory': 10,
  'conversation.earlier': 30,
  'conversation.image': 30,
  'conversation.commands': 30,
  'conversation.search': 30,
  'conversation.searchAi': 5,
  'conversation.searchCancel': 10,
  'conversation.rewindPreview': 10,
  'conversation.readFleetAgent': 30,
  'conversation.rewind': 5,
}

/** Тяжелее кадра бывают только сообщения с фото: им можно прийти частями (parts.ts). */
export const CONVERSATION_IN_PARTS = ['conversation.send', 'conversation.enqueue'] as const
