import { CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { TrackerResolutionWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import styles from '../CardScreen.module.scss'
import type { CommentWords } from '../CardScreen.types'
import { Markdown } from '../../../../shell/Markdown/Markdown'

/**
 * Строка решения под решённым пунктом (ADR 0237), как в окне: кто и когда решил - у значка
 * «решено», как решено - разметкой ниже (цитата ответа, ссылка на сообщение).
 */
export const ResolutionLine = ({
  resolution,
  words,
}: {
  resolution: TrackerResolutionWire
  words: CommentWords
}) => {
  const { t } = useTranslation()

  return (
    <div className={styles.resolution}>
      <p className={styles.resolutionHead}>
        <CircleCheck className={styles.resolutionIcon} aria-hidden />
        <span className={styles.resolutionWho}>
          {t('tracker.comments.resolvedBy', {
            who: words.author(resolution.author, resolution.via),
            when: words.moment(resolution.at),
          })}
        </span>
      </p>
      {resolution.text && <Markdown text={resolution.text} />}
    </div>
  )
}
