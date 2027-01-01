import { useTranslation } from 'react-i18next'

import type { FeedItemWire } from '@agentic-workstation/remote-protocol/wire-types'

import styles from '../Feed.module.scss'
import { flag, text, count } from '../Feed.utils'
import { clockText } from '../../../../lib/time.utils'

/**
 * Подробность отметки словами: у пропавшего будильника - его срок (мс) временем по часам, у
 * голосового звонка - откуда он и почему кончился (ADR 0104), а не слово кода.
 */
const noticeDetail = (
  t: ReturnType<typeof useTranslation>['t'],
  code: string,
  detail: string,
): string => {
  if (code === 'wakeup-lost') return clockText(Number(detail))
  if (code === 'voice-started') return t(`feed.voiceFrom.${detail}`, { defaultValue: '' })
  if (code === 'voice-ended') return t(`feed.voiceEnd.${detail}`, { defaultValue: '' })
  if (code === 'harness-changed') return t(`feed.harness.${detail}`, { defaultValue: '' })
  // Байты и счёт хуков - подробность для компьютера: на телефоне хватает самой строки.
  if (code === 'instructions-cut' || code === 'hooks-waiting') return ''

  return detail
}

/**
 * Отметка словами: у отчёта фоновой задачи (Kimi) - чем она кончилась, у прочих - их код.
 */
const noticeLabel = (t: ReturnType<typeof useTranslation>['t'], item: FeedItemWire): string => {
  const code = text(item, 'code')
  const general = t(`feed.notice.${code}`, { defaultValue: code })

  return code === 'background-report'
    ? t(`feed.backgroundReport.${text(item, 'subject')}`, { defaultValue: general })
    : general
}

/**
 * Строка одного события ленты словами: отметка IDE, сжатие, повтор, лимит, модель. Конец хода -
 * своя строка (TurnLine): у неё цветные итоги правок.
 */
const eventText = (t: ReturnType<typeof useTranslation>['t'], item: FeedItemWire): string => {
  switch (item.kind) {
    case 'notice':
      return [noticeLabel(t, item), noticeDetail(t, text(item, 'code'), text(item, 'detail'))]
        .filter(Boolean)
        .join(': ')
    case 'compact':
      return flag(item, 'pending') ? t('feed.compacting') : t('feed.compacted')
    case 'retry':
      return t('feed.retry', {
        attempt: count(item, 'attempt'),
        max: count(item, 'maxRetries') || '?',
      })
    case 'model':
      return t('feed.modelSwitch', { from: text(item, 'from'), to: text(item, 'to') })
    case 'limit':
      return count(item, 'resetsAt') > 0
        ? t('feed.limitUntil', { at: clockText(count(item, 'resetsAt')) })
        : t('feed.limit')
    default:
      return ''
  }
}

/** Служебная строка ленты - тихо, по центру: она про ход, а не часть разговора. */
export const EventLine = ({ item }: { item: FeedItemWire }) => {
  const { t } = useTranslation()
  const words = eventText(t, item)

  if (!words) return null

  return <p className={item.kind === 'notice' ? styles.notice : styles.event}>{words}</p>
}
