import type { AgentMessage } from '@agentic-workstation/remote-protocol/agent-messages'
import type { AudioFrame } from '@agentic-workstation/remote-protocol/audio-frame'
import type { FeedView } from '@agentic-workstation/remote-protocol/feed'

import type { KeyStore } from './keystore'
import type { LinkStatus } from './machine-session'
import type { SocketLike, SocketState } from './relay-socket'

/** О чём ядро телефона говорит экранам. */
export type ClientEvents = {
  /** Запечатанное слово IDE, уже открытое и разобранное. */
  message: (agentId: string, message: AgentMessage) => void
  /** Лента разговора после снимка или заплатки. */
  feed: (agentId: string, view: FeedView) => void
  status: (agentId: string, status: LinkStatus) => void
  /** Список пар поменялся: новая, забытая, отпущенная IDE. */
  machines: () => void
  /** Линия до релея этой страницы. */
  relay: (state: SocketState) => void
  /** Кадр звука ответа голосового звонка (ADR 0104). */
  audio: (agentId: string, frame: AudioFrame) => void
}

/** Из чего ядро собирается: хранилище пар, релей и сокет. */
export type ClientOptions = {
  store: KeyStore
  /** Релей этой страницы (wss:// её хоста): через него идёт новая пара. */
  relayUrl: string
  createSocket: (url: string) => SocketLike
  client: { name: string; version: string }
  now?: () => number
}
