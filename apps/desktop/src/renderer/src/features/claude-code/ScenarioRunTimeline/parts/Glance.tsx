import clsx from 'clsx'

import { useGlanceCut } from '../ScenarioRunTimeline.hooks'
import styles from '../ScenarioRunTimeline.module.scss'
import type { GlanceProps } from '../ScenarioRunTimeline.types'
import { Markdown } from '../../Markdown/Markdown'

/**
 * Текст агента в таймлайне (Glance в ACC): markdown тем же разбором, что в ленте, но мелко и
 * без нажатий - он стоит внутри нажимаемой карточки, а кнопка в кнопке нажимала бы не то.
 * Обрезка - три строки по высоте: законченный показывает начало, говорящий - последние строки;
 * край затухает, только когда правда обрезано.
 */
export const Glance = ({ text, isClamped = false, isNewest = false }: GlanceProps) => {
  const { boxRef, isCut } = useGlanceCut(isClamped)

  return (
    <div
      ref={boxRef}
      className={clsx(
        styles.glance,
        isClamped && styles.clamped,
        isNewest && styles.newest,
        isCut && styles.cut,
      )}>
      <div className={styles.glanceText} inert>
        <Markdown text={text} />
      </div>
    </div>
  )
}
