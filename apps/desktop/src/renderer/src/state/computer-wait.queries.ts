import { computerWaitOf } from '@shared/computer'
import type { ComputerWait } from '@shared/computer'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { playSound } from '../lib/sound-player'
import { QUERY_KEYS } from './query-keys'
import { useSoundPrefs } from './sounds.queries'
import { volumeOf, isAudible } from './sounds.utils'

/**
 * Чего ждёт идущий вызов Computer Use (ADR 0322): ответа на просьбу об экране или пока человек
 * отпустит мышь; не ждёт - null. Владелец - главный процесс, здесь зеркало.
 */
export const useComputerWait = (): ComputerWait | null =>
  useQuery({
    queryKey: QUERY_KEYS.computerWait,
    queryFn: async () => computerWaitOf(await invoke('computer:capsule')),
    staleTime: Infinity,
  }).data ?? null

/**
 * Держит ожидание в кэше и звучит, когда ИИ просит экран: человек смотрит в другое приложение, и
 * капсулу внизу экрана легко не заметить. Звук - вопроса, с его громкостью и выключателем.
 */
export const useComputerWaitSync = () => {
  const queryClient = useQueryClient()
  // Подписка держит настройку звуков загруженной с первого вопроса.
  const sounds = useSoundPrefs()

  useIpcEvent('computer:waits', (wait) => {
    queryClient.setQueryData<ComputerWait | null>(QUERY_KEYS.computerWait, wait)
  })
  useIpcEvent('computer:asked', () => {
    if (isAudible(sounds, 'question')) playSound('question', volumeOf(sounds, 'question'))
  })
}
