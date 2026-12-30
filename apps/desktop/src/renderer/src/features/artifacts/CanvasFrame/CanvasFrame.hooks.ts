import { useRef, useState, useEffect, useCallback, useLayoutEffect } from 'react'

import { canvasElementChip } from '@shared/canvas-chip'
import { pastedCaption } from '@shared/message-draft'

import type {
  ToCanvas,
  FromCanvas,
  PickedElement,
} from '@agentic-workstation/artifact-kit/canvas/messages'

import { useToChat } from '../artifacts.hooks'
import { useCanvasStore } from '../canvas.store'
import { invoke } from '../../../lib/ipc'
import { useIpcEvent } from '../../../lib/ipc.hooks'
import { openLink } from '../../../lib/open-link'
import { useArtifactVersions } from '../../../state/artifacts.queries'
import { useCanvasFocus } from './canvas-focus.hooks'
import { START, SHOT_NAME, SILENCE_MS, RESCUES_MAX } from './CanvasFrame.constants'
import type { CanvasPaneProps } from './CanvasFrame.types'
import { shotArea, canvasMessage } from './CanvasFrame.utils'

/** Холст грузится, показан или его байты ещё на другом компьютере. */
export type PaneState = 'loading' | 'ready' | 'missing'

/** Элемент холста, на который показали, - в чат: чипом с его местом и картинкой рядом. */
const useElementToChat = ({ card, version }: Pick<CanvasPaneProps, 'card' | 'version'>) => {
  const { send } = useToChat(card)
  const { data: versions = [] } = useArtifactVersions(card)
  const isShooting = useRef(false)

  return async (node: HTMLIFrameElement, element: PickedElement) => {
    // Пока снимок делается, холст ещё «выбирает»: второе такое же слово от него не в счёт.
    if (isShooting.current) return
    isShooting.current = true
    const width = node.offsetWidth
    const number = versions.find((one) => one.id === version)?.number ?? null
    const area = shotArea(node.getBoundingClientRect(), width, element.box)
    const data = await invoke('artifacts:shot', area).catch(() => null)
    isShooting.current = false
    useCanvasStore.getState().stopPicking()
    const chip = canvasElementChip(card, element, { version: number, width })
    if (!data) return send(chip)
    const bytes = data.slice(data.indexOf(',') + 1)
    // Файл на диске - чтобы картинка пережила перезапуск IDE, как вставленная в поле.
    const path = await invoke('claude:savePasted', { name: SHOT_NAME, data: bytes }).catch(
      () => null,
    )
    // Номер картинке поле даёт само, по её месту среди остальных.
    send(chip, { kind: 'img', value: pastedCaption(1), data, ...(path && { path }) })
  }
}

/**
 * Разговор окна с холстом (ADR 0315). Внутри чужой скрипт, поэтому слова холста проверяются
 * (canvasMessage), элемент принимается, только пока человек выбирает, а ссылка - только по его нажатию.
 */
export const usePaneBridge = ({ card, version, placeRef, isCurrent, onReady }: CanvasPaneProps) => {
  const frame = useRef<HTMLIFrameElement>(null)
  const [state, setState] = useState<PaneState>('loading')
  /** Номер загрузки: байты приехали - фрейм читает адрес заново. */
  const [round, setRound] = useState(0)
  const silence = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** «Готово» от моста и событие загрузки приходят в любом порядке: второе встречает первое. */
  const isHeard = useRef(false)
  const isWaiting = useRef(false)
  const rescues = useRef(0)
  const isInside = useCanvasFocus(frame)
  const isPicking = useCanvasStore((store) => store.picking === card.id)
  const toChat = useElementToChat({ card, version })

  // Адреса у холста нет, поэтому и назвать его в targetOrigin нельзя; ничего тайного сюда не идёт.
  const tell = useCallback((message: ToCanvas) => {
    frame.current?.contentWindow?.postMessage(message, '*')
  }, [])

  const answer = (message: FromCanvas) => {
    switch (message.aw) {
      case 'ready':
        clearTimeout(silence.current)
        isHeard.current = !isWaiting.current
        isWaiting.current = false
        setState('ready')
        if (message.page === placeRef.current.page) tell({ aw: 'place', ...placeRef.current })
        // Перешли на другую страницу холста: она начинается сверху, а не с места прежней.
        else if (isCurrent) placeRef.current = { ...START, page: message.page }
        onReady(version)
        break
      case 'place': {
        const { page, x, y, hash } = message
        if (isCurrent) placeRef.current = { page, x, y, hash }
        break
      }
      case 'picked':
        if (isCurrent && isPicking && frame.current) void toChat(frame.current, message.element)
        break
      case 'pick-off':
        if (isPicking) useCanvasStore.getState().stopPicking()
        break
      case 'link':
        // Активацию окну даёт и нажатие в самой IDE, поэтому человек должен быть ещё и в холсте.
        if (navigator.userActivation.isActive && isInside.current) openLink(message.href)
        break
    }
  }
  const latest = useRef(answer)

  useLayoutEffect(() => {
    latest.current = answer
  })

  useEffect(() => {
    const handleMessage = (event: MessageEvent<unknown>) => {
      const message = event.source === frame.current?.contentWindow && canvasMessage(event.data)
      if (message) latest.current(message)
    }

    window.addEventListener('message', handleMessage)

    return () => {
      window.removeEventListener('message', handleMessage)
      clearTimeout(silence.current)
    }
  }, [])

  useEffect(() => {
    if (state === 'ready' && isCurrent) tell({ aw: 'pick', on: isPicking })
  }, [state, isCurrent, isPicking, tell])

  useIpcEvent('artifacts:changed', () => {
    if (state === 'missing') setRound((count) => count + 1)
  })

  const handleSilence = () => {
    isWaiting.current = false
    if (state !== 'ready') return setState('missing')
    // Холст был и сам ушёл туда, где ничего нет: возвращаем его, а не пустоту на его месте.
    if (rescues.current >= RESCUES_MAX) return
    rescues.current += 1
    setRound((count) => count + 1)
  }
  const handleLoad = () => {
    clearTimeout(silence.current)
    isWaiting.current = !isHeard.current
    isHeard.current = false
    if (isWaiting.current) silence.current = setTimeout(handleSilence, SILENCE_MS)
  }

  return { frame, state, round, handleLoad }
}
