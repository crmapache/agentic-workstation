import type { MouseEvent } from 'react'
import { Sparkles, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'

import styles from '../Composer.module.scss'
import type { ImproveNoteProps } from '../Composer.types'
import { ROW_ICON_SIZE } from '../../claude.constants'
import { IMPROVE_NOTE_KEYS } from '../../improve.constants'

/** Нажатие не уводит каретку из поля, куда возвращаются слова. */
const keepCaret = (event: MouseEvent) => event.preventDefault()

/**
 * Строка над полем от кнопки «улучшить»: почему не вышло и/или дорога назад к своим
 * словам. Без ошибки - только кнопка: плашка, говорящая, что всё хорошо, читалась бы
 * тревогой. Ошибка и возврат делят одну строку - низкой панели две плашки дороги.
 */
export const ImproveNote = ({ note, canRestore, onRestore }: ImproveNoteProps) => {
  const { t } = useTranslation()

  if (!note && !canRestore) return null

  const back = canRestore && (
    <Button size="sm" variant="ghost" icon={Sparkles} onMouseDown={keepCaret} onClick={onRestore}>
      {t('claudeCode.improve.restore')}
    </Button>
  )

  if (!note) return <div className={styles.improveBack}>{back}</div>

  return (
    <div className={styles.improveNote}>
      <TriangleAlert className={styles.improveNoteIcon} size={ROW_ICON_SIZE} aria-hidden />
      <span role="status" className={styles.improveNoteText}>
        {t(IMPROVE_NOTE_KEYS[note])}
      </span>
      {back}
    </div>
  )
}
