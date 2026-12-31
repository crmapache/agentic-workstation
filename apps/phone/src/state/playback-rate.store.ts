import { create } from 'zustand'

import type { PlaybackRate } from '@agentic-workstation/live-view/playback'

type PlaybackRateStore = { rate: PlaybackRate; setRate: (rate: PlaybackRate) => void }

/** Скорость записей (ADR 0316): одна на все, пока приложение открыто, как в окне IDE. */
export const usePlaybackRateStore = create<PlaybackRateStore>((set) => ({
  rate: 1,
  setRate: (rate) => set({ rate }),
}))
