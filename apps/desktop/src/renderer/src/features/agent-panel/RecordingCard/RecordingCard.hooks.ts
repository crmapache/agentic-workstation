import { useRef, useState, useEffect } from 'react'

import type { Recording } from '@shared/recordings'

import { PictureFeed } from '@agentic-workstation/live-view/picture-feed'
import { Playback } from '@agentic-workstation/live-view/playback'
import type { PlaybackState } from '@agentic-workstation/live-view/playback'
import { decodeRows } from '@agentic-workstation/live-view/track'
import type { LiveCaption } from '@agentic-workstation/live-view/view'

import { usePlaybackRateStore } from '../playback-rate.store'
import { recordingMap, readRecording } from '../../../state/recordings.queries'

const FRAME_CLOCK = {
  now: () => performance.now(),
  next: (run: () => void) => {
    const frame = requestAnimationFrame(run)

    return () => cancelAnimationFrame(frame)
  },
}

const START: PlaybackState = { at: 0, isPlaying: false, isLoading: true, isFailed: false }

/** Обложка записи - её последний кадр; файла нет - пусто. */
export const useRecordingCover = ({ id, poster }: Recording): PictureFeed => {
  const [feed] = useState(() => new PictureFeed())
  const [from, to] = poster ?? []

  useEffect(() => {
    if (from === undefined || to === undefined) return

    void readRecording(id, from, to)
      .then((bytes) => {
        const [row] = decodeRows(bytes)

        if (row && 'picture' in row) feed.push(row.picture)
      })
      // Файла не оказалось: карточка узнаёт об этом событием, когда его откроют.
      .catch(() => undefined)
  }, [id, from, to, feed])

  return feed
}

/** Проигрыватель записи: открылся - играет. Карты нет - запись недоступна (isFailed). */
export const usePlayback = (id: string) => {
  const [feed] = useState(() => new PictureFeed())
  const [state, setState] = useState(START)
  const [caption, setCaption] = useState<LiveCaption | null>(null)
  const { rate, setRate } = usePlaybackRateStore()
  const playback = useRef<Playback | null>(null)

  useEffect(() => {
    let isGone = false

    void recordingMap(id)
      .catch(() => null)
      .then((map) => {
        if (isGone) return
        if (!map) return setState({ ...START, isLoading: false, isFailed: true })

        playback.current = new Playback(
          map,
          (from, to) => readRecording(id, from, to),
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
  }, [id, feed])

  useEffect(() => playback.current?.setRate(rate), [rate])

  const toggle = () => (state.isPlaying ? playback.current?.pause() : playback.current?.play())
  const seek = (at: number) => playback.current?.seek(at)
  const skip = (by: number) => playback.current?.skip(by)

  return { feed, state, caption, rate, toggle, seek, skip, setRate }
}
