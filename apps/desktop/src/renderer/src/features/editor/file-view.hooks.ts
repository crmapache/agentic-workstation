import { useRef, useEffect } from 'react'

import { useSelectionStore } from '../../state/selection.store'
import type { WatchSource } from './outside-watch'
import { watchOutsideFiles } from './outside-watch'

/**
 * Файл вне проекта на виду (картинка, PDF) - под слежением, как открытый текст вне проекта:
 * агент перезаписал скриншот или отчёт - вкладка показывает новый. Файл проекта видит
 * слежение проекта.
 */
export const useWatchOutsideFile = (source: WatchSource, projectId: string, path: string) => {
  useEffect(() => {
    watchOutsideFiles(source, [{ projectId, path }])

    return () => watchOutsideFiles(source, [])
  }, [source, projectId, path])
}

/**
 * Файл, который показывали, удалили на диске - вкладка закрывается сама, как у текста без
 * своих правок (WebStorm так же). Открыли то, чего уже нет, - вкладка остаётся и говорит, что
 * файла нет. shown - вид прочитанного, при котором файл был на экране (image, pdf).
 */
export const useCloseWhenGone = (
  projectId: string,
  path: string,
  read: { kind: string } | undefined,
  shown: string,
) => {
  const closeTabs = useSelectionStore((state) => state.closeTabs)
  const wasShown = useRef(false)

  useEffect(() => {
    if (read?.kind === shown) wasShown.current = true
    else if (read?.kind === 'missing' && wasShown.current) closeTabs(projectId, [path])
  }, [closeTabs, projectId, path, read, shown])
}
