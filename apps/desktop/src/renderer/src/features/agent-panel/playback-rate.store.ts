import { create } from 'zustand'

import type { PlaybackRate } from '@agentic-workstation/live-view/playback'

type PlaybackRateStore = { rate: PlaybackRate; setRate: (rate: PlaybackRate) => void }

/**
 * Скорость записей (ADR 0316): одна на все и до перезапуска IDE. Разбирают несколько записей подряд, и
 * ставить её каждой заново незачем; назавтра запись снова идёт как шла.
 */
export const usePlaybackRateStore = create<PlaybackRateStore>((set) => ({
  rate: 1,
  setRate: (rate) => set({ rate }),
}))
