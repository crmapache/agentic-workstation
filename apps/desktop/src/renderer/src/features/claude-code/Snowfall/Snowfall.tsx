import { SNOW_FLAKES } from '../holiday.constants'
import { useHoliday } from '../holiday.hooks'
import styles from './Snowfall.module.scss'

/**
 * Снег над лентой с 24 декабря по 3 января (как в ACC): плоские точки падают и пропадают
 * у нижнего края - сугроб закрывал бы разговор. Слой не ловит мышь: лента - выделяемый
 * текст. С reduced motion снега нет вовсе: застывшая снежинка - просто соринка.
 */
export const Snowfall = () => {
  const isHoliday = useHoliday()

  if (!isHoliday) return null

  return (
    <div className={styles.snowfall} aria-hidden>
      {Array.from({ length: SNOW_FLAKES }, (_, index) => (
        <span key={index} className={styles.flake} />
      ))}
    </div>
  )
}
