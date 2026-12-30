import { useState, useEffect } from 'react'

import type { LivePictures } from '@shared/live-pictures'

import { PictureFeed } from '@agentic-workstation/live-view/picture-feed'
import type { LiveView } from '@agentic-workstation/live-view/view'

import { WATCH_RENEW_MS } from '../live-panel.constants'
import { invoke } from '../../../lib/ipc'
import { useIpcEvent } from '../../../lib/ipc.hooks'

/**
 * Смотреть разговор: что в окошке (null - окошка нет) и кадры, которые идут мимо React. Просьба
 * повторяется, пока компонент жив: главный процесс сам забывает окно, которое замолчало.
 */
export const useLiveView = (conversationId: string, pictures: LivePictures) => {
  const [view, setView] = useState<LiveView | null>(null)
  const [feed] = useState(() => new PictureFeed())

  useIpcEvent('live:changed', (changed) => {
    if (changed.conversationId === conversationId) setView(changed.view)
  })
  useIpcEvent('live:picture', ({ conversationId: from, picture }) => {
    if (from === conversationId) feed.push(picture)
  })

  useEffect(() => {
    const watch = () => void invoke('live:watch', { conversationId, pictures })
    const timer = setInterval(watch, WATCH_RENEW_MS)

    watch()

    return () => clearInterval(timer)
  }, [conversationId, pictures])

  useEffect(
    () => () => {
      void invoke('live:unwatch', { conversationId })
    },
    [conversationId],
  )

  return { view, feed }
}
