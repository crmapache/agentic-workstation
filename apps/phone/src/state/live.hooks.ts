import { useState, useEffect } from 'react'

import { PictureFeed } from '@agentic-workstation/live-view/picture-feed'
import type { LiveWire } from '@agentic-workstation/remote-protocol/live-wire-types'

import { useClient } from '../lib/client'
import { usePageVisible } from '../lib/page-visible.hooks'

/**
 * Живая картинка разговора (ADR 0310): что в окошке (null - окошка нет) и кадры мимо React. Страница
 * спрятана (телефон погас, открыто другое приложение) - смотреть перестаёт: кадры ехали бы впустую.
 */
export const useLiveView = (agentId: string, conversationId: string, pictures: boolean) => {
  const client = useClient()
  const isVisible = usePageVisible()
  const [view, setView] = useState<LiveWire | null>(null)
  const [feed] = useState(() => new PictureFeed())

  useEffect(() => {
    if (!isVisible) return

    return client.live.watch({
      agentId,
      conversationId,
      pictures,
      view: setView,
      picture: (picture) => feed.push(picture),
    })
  }, [client, agentId, conversationId, pictures, isVisible, feed])

  return { view, feed }
}
