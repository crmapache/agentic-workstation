import { randomUUID } from 'node:crypto'

import type { AgentPanelState } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import type { ProviderId } from '@shared/providers'
import type {
  VoiceView,
  VoiceStart,
  VoiceOrigin,
  VoiceRegion,
  VoiceCallEnd,
  VoiceCallView,
  VoiceKeyCheck,
  VoiceLanguage,
  VoiceCapability,
  VoiceStartOutcome,
  VoiceStartRefusal,
  VoiceSetKeyOutcome,
} from '@shared/voice'
import type { VoiceReadRefusal } from '@shared/voice-reading'

import type { ConversationsPort } from '../remote/bridge/bridge-ports'
import { previewVoice } from './voice-preview'
import type { VoiceSamples } from './voice-samples'
import type { VoiceStore } from './voice-store'
import type { Timer, Utterance } from './call/utterances'
import { VoiceCall } from './call/voice-call'
import type { VoiceEndpoint } from './call/voice-endpoint'
import { sampleOf } from './call/voice-phrases'
import type { DeepgramDial } from './deepgram/deepgram-link'
import type { ReadRequest } from './reading/voice-reader'
import { VoiceReader } from './reading/voice-reader'

/**
 * Экран в звонке (ADR 0134, 0135, 0140): готов ли показ в проекте (коннектор, Computer Use и
 * Browser) - тогда звонок может показывать на экране; начало звонка с экраном, каждая перемена его
 * состояния (пульт сбоку экрана), забрать ли реплику человека в ответ ожиданию агента, сколько
 * пометок он нарисовал к реплике и конец звонка - убрать показ и пульт, вернуть к чату.
 */
export type WalkthroughHooks = {
  isReady: (projectPath: string) => boolean
  started: (conversationId: string) => void
  viewed: (call: VoiceCallView) => void
  intercept: (conversationId: string, utterance: Utterance) => boolean
  drawn: (conversationId: string) => number
  ended: (conversationId: string, reason: VoiceCallEnd) => void
}

export type VoiceServiceDeps = {
  store: VoiceStore
  /** Панели провайдеров - тем же портом, что у телефона. */
  panels: () => readonly ConversationsPort[]
  /** Папка проекта Home (ADR 0059); нет - звонить некуда. */
  homePath: () => string | null
  dial: DeepgramDial
  timer: Timer
  now: () => number
  /** Образцы голосов для «Прослушать» и звук «Прочитать вслух», сохранённые на месяц. */
  samples: VoiceSamples
  checkKey: (key: string, region: VoiceRegion) => Promise<VoiceKeyCheck>
  onView: (view: VoiceView) => void
  /**
   * Звонок кончился, с последним видом (шёл ли показ) и причиной: работа ИИ на экране кончается с
   * ним (ADR 0150).
   */
  onEnded?: ((call: VoiceCallView, reason: VoiceCallEnd) => void) | undefined
  /** Показ на экране (ADR 0134, 0140); нет - звонки только голосом. */
  walkthrough?: WalkthroughHooks | undefined
  /**
   * Звонок поменялся или кончился (null): Computer Use держит паузу звонка и показывает его кнопки
   * в капсуле (ADR 0150).
   */
  onCall?: ((call: VoiceCallView | null) => void) | undefined
}

/** Таймер на setTimeout: отмена - функцией. */
export const realTimer: Timer = (run, ms) => {
  const handle = setTimeout(run, ms)

  return () => clearTimeout(handle)
}

/**
 * Голосовой режим IDE (ADR 0104, 0140): настройки, ключ и звонок. Звонок один на IDE: из поля ввода
 * чата - в этом чате, с телефона - в новом разговоре Home у провайдера из настроек. Живёт, пока его
 * не положит человек; лента и состояние панелей доходят до него отсюда.
 */
export class VoiceService {
  /** Звонок и его панель. */
  private active: { call: VoiceCall; provider: ProviderId } | null = null
  /**
   * Звонок поднимается (разговор ещё открывается): бронь ставится до первого ожидания, иначе два
   * старта в одну секунду (двойное нажатие, панель и телефон) открыли бы два звонка.
   */
  private starting = false
  /** «Прочитать вслух» у ответов (ADR 0106): тот же ключ, голоса и диск, что у звонка. */
  private readonly reader: VoiceReader

  constructor(private readonly deps: VoiceServiceDeps) {
    const { store, samples, dial, timer } = deps

    this.reader = new VoiceReader({ store, cache: samples, dial, timer })
  }

  /** Можно ли звонить сейчас: телефону - в список машины. */
  get capability(): VoiceCapability {
    return this.deps.store.capability
  }

  view(): VoiceView {
    return this.deps.store.view(this.active?.call.view ?? null)
  }

  async setSettings(value: unknown): Promise<VoiceView> {
    await this.deps.store.set(value)
    this.active?.call.applySettings(this.deps.store.settings)

    return this.changed()
  }

  /**
   * Новый ключ или null - забыть. Негодный по виду ключ не пишется: в подпротокол WebSocket он
   * не встанет. Ключ сменили посреди звонка - звонок кладётся: прежний ключ не должен работать.
   */
  async setKey(key: string | null): Promise<VoiceSetKeyOutcome> {
    const outcome = await this.deps.store.setKey(key)

    if (!outcome.ok) return outcome

    this.active?.call.end('hangup')

    return { ok: true, view: this.changed() }
  }

  /**
   * Образец голоса для «Прослушать»: с диска, если его уже слушали за месяц, иначе - от Deepgram.
   * Ключа нет или Deepgram не ответил - null.
   */
  preview(language: VoiceLanguage, voice: string): Promise<Uint8Array | null> {
    const { store, samples, dial, timer } = this.deps
    const { key, settings } = store
    const { speed, region } = settings
    const text = sampleOf(language)

    return samples.get({ language, voice, speed, text }, () =>
      key
        ? previewVoice({ key, region, language, voice, speed, text, dial, timer })
        : Promise.resolve(null),
    )
  }

  /**
   * Прочитать ответ вслух (ADR 0106); нельзя - причина. Пока идёт звонок - нельзя: его голос и
   * микрофон заняты, а чтение в динамик звонок принял бы за человека.
   */
  read(request: ReadRequest): VoiceReadRefusal | null {
    const { capability } = this.deps.store

    if (!capability.available) return capability.reason
    if (this.active || this.starting) return 'call'

    return this.reader.read(request)
  }

  /** Остановить чтение конечной точки (окно или телефон) - только то, что она начала под этим id. */
  stopReading(owner: string, id: string): void {
    this.reader.stop(owner, id)
  }

  /** Проверить ключ: присланный (ещё не сохранённый) или сохранённый. */
  checkKey(key?: string | null): Promise<VoiceKeyCheck> {
    const candidate = key?.trim() || this.deps.store.key

    if (!candidate) return Promise.resolve('invalid')

    return this.deps.checkKey(candidate, this.deps.store.settings.region)
  }

  /** Звонок с телефона (ADR 0104): новый разговор в Home, Deepgram, «слушаю». Экрана у него нет. */
  async startHome(endpoint: VoiceEndpoint): Promise<VoiceStartOutcome> {
    const { store, panels, homePath } = this.deps
    const ready = this.readyToCall()

    if (!ready.ok) return ready

    const { settings } = store
    const port = panels().find((candidate) => candidate.provider === settings.provider)
    const home = homePath()

    if (!port?.info()) return { ok: false, reason: 'noProvider' }
    if (!home) return { ok: false, reason: 'failed' }

    const conversation = () =>
      port.newConversation(home, { permissionMode: settings.permissionMode })

    return this.dial(conversation, { endpoint, port, key: ready.key, canShow: false })
  }

  /**
   * Звонок из поля ввода чата (ADR 0140): в этом разговоре панели, а пустая вкладка - в новом
   * разговоре проекта в режиме новых вкладок человека. Готов в проекте Walkthrough (коннектор,
   * Computer Use и Browser) - звонок может показывать на экране, когда человек попросит.
   */
  async start(endpoint: VoiceEndpoint, request: VoiceStart): Promise<VoiceStartOutcome> {
    const ready = this.readyToCall()

    if (!ready.ok) return ready

    const { projectPath, conversationId } = request
    const canShow =
      endpoint.origin === 'desktop' && (this.deps.walkthrough?.isReady(projectPath) ?? false)
    const port = this.deps.panels().find((candidate) => candidate.provider === request.provider)

    if (!port?.info()) return { ok: false, reason: 'noProvider' }

    // Разговор закрыли, пока человек тянулся к кнопке, - звонить некуда.
    if (conversationId && !conversationOf(port.getState(), conversationId)) return FAILED

    const conversation = async () => {
      if (conversationId) return conversationId

      const permissionMode = await port.newTabMode?.(projectPath)

      return port.newConversation(projectPath, permissionMode ? { permissionMode } : {})
    }

    return this.dial(conversation, { endpoint, port, key: ready.key, canShow })
  }

  /** Звонок этого разговора, который может показывать на экране; нет такого - null. */
  callIn(conversationId: string): VoiceCall | null {
    const call = this.active?.call

    return call?.screen && call.conversationId === conversationId ? call : null
  }

  /** Можно ли звонить сейчас: голос доступен, ключ есть, другого звонка нет. */
  private readyToCall(): { ok: true; key: string } | { ok: false; reason: VoiceStartRefusal } {
    const { capability, key } = this.deps.store

    if (!capability.available) return { ok: false, reason: capability.reason }
    if (!key) return { ok: false, reason: 'noKey' }
    if (this.active || this.starting) return { ok: false, reason: 'busy' }

    return { ok: true, key }
  }

  /**
   * Поднять звонок: бронь - до первого ожидания и до конца подъёма (два старта в одну секунду
   * открыли бы два звонка), чтение вслух молчит - звонок заговорит сам, а чтение в тот же динамик
   * его уши приняли бы за человека.
   */
  private async dial(
    conversation: () => Promise<string>,
    line: CallLine,
  ): Promise<VoiceStartOutcome> {
    this.starting = true
    this.reader.stopAll()

    try {
      return await this.open(line, await conversation())
    } catch (error) {
      console.warn('Voice: the call conversation did not open', error)

      return FAILED
    } finally {
      this.starting = false
    }
  }

  private async open(line: CallLine, conversationId: string): Promise<VoiceStartOutcome> {
    const { endpoint, port, key, canShow } = line
    const { settings } = this.deps.store
    const call = new VoiceCall({
      id: randomUUID(),
      conversationId,
      view: {
        provider: port.provider,
        origin: endpoint.origin,
        startedAt: this.deps.now(),
        screen: canShow ? 'ready' : null,
      },
      settings,
      key,
      dial: this.deps.dial,
      timer: this.deps.timer,
      now: this.deps.now,
      endpoint,
      agent: {
        send: (text, voice) => port.send(conversationId, { text, images: [], voice }),
        interrupt: () => port.interrupt(conversationId),
        notice: (code, detail) => port.voiceNotice(conversationId, code, detail),
      },
      checkKey: () => this.checkKey(),
      onView: () => this.changed(),
      onEnded: (reason) => this.ended(call, reason),
      onSpoken: (spoken) => this.reader.keep(spoken),
      show: canShow
        ? {
            intercept: (utterance) =>
              this.deps.walkthrough?.intercept(conversationId, utterance) ?? false,
            drawn: () => this.deps.walkthrough?.drawn(conversationId) ?? 0,
          }
        : undefined,
    })

    const feed = await port.getFeed(conversationId).catch(() => null)

    this.active = { call, provider: port.provider }

    try {
      call.start(feed?.items ?? [])
      call.conversation(conversationOf(port.getState(), conversationId))
      if (canShow) this.deps.walkthrough?.started(conversationId)
    } catch (error) {
      // Звонок не поднялся (Deepgram не принял соединение) - он не должен висеть «занято».
      console.warn('Voice: the call did not start', error)
      call.end('deepgram')

      return FAILED
    }

    this.changed()

    return { ok: true, call: call.view }
  }

  /** Конечная точка этого вида пропала (окно IDE закрыли или оно упало): её звонок кончается. */
  endFrom(origin: VoiceOrigin): void {
    if (this.active?.call.view.origin === origin) this.active.call.end('lostLine')
  }

  /** Звонок по id - для команд конечной точки; чужой или кончившийся - null. */
  call(id: string): VoiceCall | null {
    return this.active?.call.view.id === id ? this.active.call : null
  }

  end(id: string, reason: VoiceCallEnd = 'hangup'): void {
    this.call(id)?.end(reason)
  }

  /**
   * Пауза звонка с компьютера (ADR 0150) - кнопка в капсуле и в полосе звонка. Звонок с телефона
   * ставит её сам, погасшим экраном, и снимает первым же звуком микрофона: кнопка ему не нужна.
   */
  pause(id: string, on: boolean): void {
    const call = this.call(id)

    if (call?.view.origin !== 'desktop') return

    if (on) call.pause()
    else call.resume()
  }

  feed(patch: FeedPatch): void {
    this.active?.call.feed(patch)
  }

  state(provider: ProviderId, state: AgentPanelState): void {
    const active = this.active

    if (!active || active.provider !== provider) return

    active.call.conversation(conversationOf(state, active.call.conversationId))
  }

  shutdown(): void {
    this.reader.stopAll()
    this.active?.call.end('shutdown')
  }

  private ended(call: VoiceCall, reason: VoiceCallEnd): void {
    if (this.active?.call !== call) return

    this.active = null
    if (call.screen) this.deps.walkthrough?.ended(call.conversationId, reason)
    this.deps.onEnded?.(call.view, reason)
    this.changed()
  }

  private changed(): VoiceView {
    const view = this.view()

    this.deps.onCall?.(view.call)
    if (view.call?.screen) this.deps.walkthrough?.viewed(view.call)
    this.deps.onView(view)

    return view
  }
}

const FAILED: VoiceStartOutcome = { ok: false, reason: 'failed' }

/**
 * С кем и как звонить: конечная точка, панель провайдера, ключ Deepgram и может ли звонок
 * показывать на экране (ADR 0140).
 */
type CallLine = {
  endpoint: VoiceEndpoint
  port: ConversationsPort
  key: string
  canShow: boolean
}

const conversationOf = (state: AgentPanelState, id: string) =>
  state.conversations.find((conversation) => conversation.id === id) ?? null
