import type { CalendarSourceView } from '@shared/calendar'
import { isAiSourceKind } from '@shared/calendar'

import type { SourceStatus } from './SourcesPanel.types'

/**
 * Что сказать под источником: читается (и кем), ждёт очереди или человека у экрана, почему не
 * прочитался, когда прочитан в последний раз. Сбой главнее старой удачи: человеку важнее, что сейчас не так.
 */
export const sourceStatus = (source: CalendarSourceView): SourceStatus => {
  const { sync } = source

  if (source.needsSetup) return { key: 'calendar.status.needsSetup', tone: 'warning' }
  if (sync.phase === 'running') {
    return {
      key: isAiSourceKind(source.kind) ? 'calendar.status.reading' : 'calendar.status.syncing',
      tone: 'busy',
    }
  }
  if (sync.phase === 'queued') return { key: 'calendar.status.queued', tone: 'busy' }
  // Экран ждёт человека: это главнее причины браузера - ИИ ещё прочитает (ADR 0177).
  if (sync.phase === 'away') return { key: 'calendar.status.away', tone: 'busy' }
  if (sync.failure) return { key: `calendar.failures.${sync.failure}`, tone: 'danger' }
  if (sync.warning) return { key: 'calendar.status.suspiciousEmpty', tone: 'warning' }

  return sync.lastOkAt === null
    ? { key: 'calendar.status.never', tone: 'muted' }
    : { key: 'calendar.status.synced', values: { count: sync.count }, tone: 'muted' }
}

/**
 * Сколько календарей не прочиталось: точка на кнопке панели горит ровно тогда, когда в списке есть
 * красная строка. Пока календарь читается заново, он не сбойный.
 */
export const failedCount = (sources: readonly CalendarSourceView[]): number =>
  sources.filter((source) => sourceStatus(source).tone === 'danger').length
