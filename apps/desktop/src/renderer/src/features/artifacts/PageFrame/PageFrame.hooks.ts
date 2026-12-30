import { useRef, useState, useEffect, useCallback, useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { artifactCommentsChip } from '@shared/artifact-link'
import { PAGE_ORIGIN } from '@shared/artifacts'

import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'
import type { ToPage, FromPage } from '@agentic-workstation/artifact-kit/page/messages'

import { useToChat } from '../artifacts.hooks'
import { paletteOf } from '../artifacts.utils'
import { invoke } from '../../../lib/ipc'
import { useIpcEvent } from '../../../lib/ipc.hooks'
import { openLink } from '../../../lib/open-link'
import type { PageFrameProps } from './PageFrame.types'
import { chipThreadsOf } from './PageFrame.utils'

/** Что сейчас с фреймом: грузится, показывает страницу или её байтов здесь ещё нет. */
export type FrameState = 'loading' | 'ready' | 'missing'

/**
 * Разговор окна со страницей (ADR 0278). Фрейм живёт на своём адресе и просит обо всём сообщениями:
 * комментарии, ссылки и файлы идут отсюда каналами IPC. Слушаем только свой фрейм и только его адрес.
 */
export const usePageBridge = ({ card, version, commentsAsk, isShown }: PageFrameProps) => {
  const { t } = useTranslation()
  const frame = useRef<HTMLIFrameElement>(null)
  const [state, setState] = useState<FrameState>('loading')
  const { send } = useToChat(card)
  const { id, palette } = card
  // Ссылка на ветку - только пока гости видят комментарии (ADR 0305).
  const address = card.guests ? card.link : null

  const tell = useCallback((message: ToPage) => {
    frame.current?.contentWindow?.postMessage(message, PAGE_ORIGIN)
  }, [])

  const threadsToChat = async (ids: string[]) => {
    const threads = chipThreadsOf((await invoke('artifacts:threads', { id })) as Thread[], ids)
    const [first] = threads
    const words = first?.messages[0]
    const label =
      threads.length === 1 && words
        ? `${words.by}: ${words.text}`
        : t('artifacts.comments.chip', { count: threads.length, title: card.title })

    if (threads.length > 0) send(artifactCommentsChip(card, threads, label))
  }

  const answer = async (message: FromPage) => {
    switch (message.aw) {
      case 'ready':
        setState('ready')
        tell({ aw: 'palette', palette: paletteOf(palette) })
        tell({ aw: 'address', address })
        if (commentsAsk > 0) tell({ aw: 'open-comments' })
        break
      case 'missing':
        setState('missing')
        break
      case 'comment': {
        const ok = await invoke('artifacts:comment', { id, act: message.act }).catch(() => false)
        tell({ aw: 'done', call: message.call, ok })
        break
      }
      case 'to-chat':
        await threadsToChat(message.threadIds)
        break
      case 'seen':
        await invoke('artifacts:seen', { id })
        break
      case 'link':
        openLink(message.href)
        break
      case 'save-file':
        await invoke('artifacts:saveFile', { id, version, src: message.src, name: message.name })
        break
    }
  }
  const latest = useRef(answer)

  useLayoutEffect(() => {
    latest.current = answer
  })

  useEffect(() => {
    const handleMessage = (event: MessageEvent<FromPage>) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== PAGE_ORIGIN) return
      void latest.current(event.data)
    }

    window.addEventListener('message', handleMessage)

    return () => window.removeEventListener('message', handleMessage)
  }, [])

  useEffect(() => tell({ aw: 'palette', palette: paletteOf(palette) }), [palette, tell])
  useEffect(() => tell({ aw: 'address', address }), [address, tell])
  useEffect(() => {
    if (commentsAsk > 0) tell({ aw: 'open-comments' })
  }, [commentsAsk, tell])

  useEffect(() => {
    if (!isShown) tell({ aw: 'rest' })
  }, [isShown, tell])

  // Новые слова гостей, ответ агента, второй компьютер: ветки фрейму - свежие, набранное не теряется.
  useIpcEvent('artifacts:changed', () => {
    void invoke('artifacts:threads', { id }).then((threads) =>
      tell({ aw: 'threads', threads: threads as Thread[] }),
    )
  })

  return { frame, state }
}
