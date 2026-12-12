import type { Mock } from 'vitest'
import { vi } from 'vitest'

import type { Conversation } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import type {
  VoiceCue,
  VoiceScreen,
  VoiceCallEnd,
  VoiceOutgoing,
  VoiceSettings,
} from '@shared/voice'
import { DEFAULT_VOICE_SETTINGS } from '@shared/voice'

import type { SpokenAnswer } from '../mouth-answer'
import { PAUSE_MS } from '../utterances'
import type { Utterance } from '../utterances'
import { VoiceCall } from '../voice-call'
import type { DeepgramDial, DeepgramHandlers } from '../../deepgram/deepgram-link'

/**
 * Звонок для тестов: Deepgram - поддельные сокеты (STT и TTS), часы - ручные таймеры, разговор и
 * конечная точка записывают, что им пришло. Общий у тестов звонка и слова человека (ADR 0187).
 */

type Socket = { url: string; handlers: DeepgramHandlers; sent: Array<string | Uint8Array> }

export const harness = (
  screen: VoiceScreen | null = null,
  intercept?: (utterance: Utterance) => boolean,
  drawn?: () => number,
  settings: Partial<VoiceSettings> = {},
) => {
  const sockets: Socket[] = []
  const dial: DeepgramDial = (url, _key, handlers) => {
    const socket: Socket = { url, handlers, sent: [] }

    sockets.push(socket)
    queueMicrotask(() => handlers.open())

    return { send: (data) => socket.sent.push(data), close: () => undefined }
  }
  const timers: Array<{ run: () => void; ms: number }> = []
  const cues: VoiceCue[] = []
  const played: Array<{ epoch: number; frame: number }> = []
  const sent: Array<{ text: string; voice: VoiceOutgoing }> = []
  const ended: VoiceCallEnd[] = []
  const interrupt: Mock<() => void> = vi.fn()
  const notices: Array<{ code: string; detail: string }> = []
  const checkKey: Mock<() => Promise<'ok'>> = vi.fn(() => Promise.resolve('ok' as const))
  const spoken: SpokenAnswer[] = []
  /** Часы звонка: тест двигает их сам. */
  const clock = { now: 0 }
  const call = new VoiceCall({
    id: 'call',
    conversationId: 'c1',
    view: { provider: 'claude', origin: 'desktop', screen, startedAt: 0 },
    settings: { ...DEFAULT_VOICE_SETTINGS, enabled: true, ...settings },
    key: 'k',
    dial,
    timer: (run, ms) => {
      const entry = { run, ms }

      timers.push(entry)

      return () => timers.splice(timers.indexOf(entry), 1)
    },
    now: () => clock.now,
    endpoint: {
      origin: 'desktop',
      play: (_pcm, epoch, frame) => played.push({ epoch, frame }),
      cue: (cue) => cues.push(cue),
    },
    agent: {
      send: (text, voice) => {
        sent.push({ text, voice })

        return Promise.resolve()
      },
      interrupt,
      notice: (code, detail) => notices.push({ code, detail }),
    },
    checkKey,
    onView: () => undefined,
    onEnded: (reason) => ended.push(reason),
    onSpoken: (answer) => spoken.push(answer),
    show:
      intercept || drawn
        ? { intercept: intercept ?? (() => false), drawn: drawn ?? (() => 0) }
        : undefined,
  })

  const listen = () => sockets.filter((socket) => socket.url.includes('/v2/listen')).at(-1)
  const speak = () => sockets.filter((socket) => socket.url.includes('/v2/speak')).at(-1)
  const speakers = () => sockets.filter((socket) => socket.url.includes('/v2/speak'))
  const says = (socket: Socket | undefined) =>
    (socket?.sent ?? [])
      .filter((data) => typeof data === 'string')
      .map((data) => JSON.parse(data) as { type: string; text?: string })
  const turn = (event: string, transcript: string, languages = ['ru'], confidence = 0.95) =>
    listen()?.handlers.text(
      JSON.stringify({
        type: 'TurnInfo',
        event,
        turn_index: 0,
        transcript,
        words: transcript.split(' ').map((word) => ({ word, confidence })),
        languages,
      }),
    )
  const state = (status: Conversation['status'], pending: Conversation['pending'] = null) =>
    call.conversation({ id: 'c1', status, pending } as Conversation)
  const answer = (text: string, streaming: boolean, id = 'a1'): FeedPatch => ({
    conversationId: 'c1',
    upserts: [{ kind: 'assistant', id, parentToolUseId: null, text, streaming }],
  })
  const lastState = () => cues.filter((cue) => cue.kind === 'state').at(-1)
  /** Человек замолчал дольше паузы: реплика, что её ждала, уходит в чат. */
  const pause = () => timers.find((timer) => timer.ms === PAUSE_MS)?.run()

  return {
    call,
    clock,
    sockets,
    timers,
    cues,
    played,
    sent,
    spoken,
    speakers,
    ended,
    interrupt,
    notices,
    checkKey,
    listen,
    speak,
    says,
    turn,
    state,
    answer,
    lastState,
    pause,
  }
}

export const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
