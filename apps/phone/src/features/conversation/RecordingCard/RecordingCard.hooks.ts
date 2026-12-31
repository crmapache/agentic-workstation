import { useRef, useState, useEffect } from 'react'

import { PictureFeed } from '@agentic-workstation/live-view/picture-feed'
import { Playback } from '@agentic-workstation/live-view/playback'
import type { PlaybackState } from '@agentic-workstation/live-view/playback'
import { decodeRows } from '@agentic-workstation/live-view/track'
import type { LiveCaption } from '@agentic-workstation/live-view/view'
import type { RecordingWire } from '@agentic-workstation/remote-protocol/live-wire-types'

import { useClient } from '../../../lib/client'
import { usePlaybackRateStore } from '../../../state/playback-rate.store'
import { recordingMap, readRecording } from '../../../state/recordings.queries'

const FRAME_CLOCK = {
  now: () => performance.now(),
  next: (run: () => void) => {
    const frame = requestAnimationFrame(run)

    return () => cancelAnimationFrame(frame)
  },
}

const START: PlaybackState = { at: 0, isPlaying: false, isLoading: true, isFailed: false }

/** Обложка записи - её последний кадр, с компьютера; не приехала - пусто, запись всё равно откроется. */
export const useRecordingCover = (agentId: string, { id, poster }: RecordingWire): PictureFeed => {
  const client = useClient()
  const [feed] = useState(() => new PictureFeed())
  const [from, to] = poster ?? []

  useEffect(() => {
    if (from === undefined || to === undefined) return

    void readRecording(client, agentId, id, from, to)
      .then((bytes) => {
        const [row] = decodeRows(bytes)

        if (row && 'picture' in row) feed.push(row.picture)
      })
      .catch(() => undefined)
  }, [client, agentId, id, from, to, feed])

  return feed
}

/** Проигрыватель записи: открылся - играет, куски едут с компьютера по дороге. */
export const usePlayback = (agentId: string, id: string) => {
  const client = useClient()
  const [feed] = useState(() => new PictureFeed())
  const [state, setState] = useState(START)
  const [caption, setCaption] = useState<LiveCaption | null>(null)
  const { rate, setRate } = usePlaybackRateStore()
  const playback = useRef<Playback | null>(null)

  useEffect(() => {
    let isGone = false

    void recordingMap(client, agentId, id)
      .catch(() => null)
      .then((map) => {
        if (isGone) return
        if (!map) return setState({ ...START, isLoading: false, isFailed: true })

        playback.current = new Playback(
          map,
          (from, to) => readRecording(client, agentId, id, from, to),
          {
            picture: (picture) => feed.push(picture),
            caption: setCaption,
            changed: setState,
          },
          FRAME_CLOCK,
        )
        playback.current.setRate(usePlaybackRateStore.getState().rate)
        playback.current.play()
      })

    return () => {
      isGone = true
      playback.current?.close()
      playback.current = null
    }
  }, [client, agentId, id, feed])

  useEffect(() => playback.current?.setRate(rate), [rate])

  const toggle = () => (state.isPlaying ? playback.current?.pause() : playback.current?.play())
  const seek = (at: number) => playback.current?.seek(at)

  return { feed, state, caption, rate, toggle, seek, setRate }
}
