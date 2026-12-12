import { watch } from 'node:fs'
import type { FSWatcher } from 'node:fs'

import { WATCH_QUIET_MS } from './harness.constants'
import type { WatchSpec } from './scan/found-item'

const specKey = (spec: WatchSpec) => `${spec.dir}|${spec.recursive}|${(spec.names ?? []).join(',')}`

/**
 * Слежение за папками харнесса, пока вид открыт (ADR 0185). Папка - целиком (recursive: скиллы,
 * правила) или только нужные имена в ней: в ~/.claude рядом пишутся история и кэши, и скан на
 * каждую их запись был бы впустую. Нет папки - не следим: её появление заметит слежение за
 * родителем по имени, а вид пересканирует при следующем открытии. События копятся и уходят
 * одним вызовом после тишины.
 */
export class HarnessWatch {
  private readonly watchers = new Map<string, FSWatcher>()
  private quiet: NodeJS.Timeout | null = null

  constructor(private readonly onChange: () => void) {}

  /** Набор целиком: прежние слежения, которых нет в новом, закрываются. */
  set(specs: readonly WatchSpec[]): void {
    const wanted = new Map(specs.map((spec) => [specKey(spec), spec]))

    for (const [key, watcher] of this.watchers) {
      if (wanted.has(key)) continue

      watcher.close()
      this.watchers.delete(key)
    }

    for (const [key, spec] of wanted) {
      if (!this.watchers.has(key)) this.start(key, spec)
    }
  }

  dispose(): void {
    if (this.quiet) clearTimeout(this.quiet)

    this.quiet = null

    for (const watcher of this.watchers.values()) watcher.close()

    this.watchers.clear()
  }

  private start(key: string, spec: WatchSpec): void {
    try {
      const watcher = watch(spec.dir, { recursive: spec.recursive }, (_event, name) => {
        const first = typeof name === 'string' ? name.split(/[\\/]/)[0] : undefined

        if (spec.names && first !== undefined && !spec.names.includes(first)) return

        this.schedule()
      })

      // Папку удалили или отняли доступ: слежение кончилось, скан вида это переживёт.
      watcher.on('error', () => {
        watcher.close()
        this.watchers.delete(key)
      })
      this.watchers.set(key, watcher)
    } catch {
      // Нет папки - нечего ждать: её родитель следится по имени.
    }
  }

  private schedule(): void {
    if (this.quiet) clearTimeout(this.quiet)

    this.quiet = setTimeout(() => {
      this.quiet = null
      this.onChange()
    }, WATCH_QUIET_MS)
  }
}
