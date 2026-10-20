import { GARLAND_BULBS } from '../holiday.constants'
import { useHoliday } from '../holiday.hooks'
import styles from './Garland.module.scss'

/**
 * Гирлянда одной строкой под шапкой панели с 24 декабря по 3 января (как в ACC), но
 * плоская (ADR 0006): провод - провисы линией, лампочки - точки цветами ролей, мигают
 * прозрачностью, без свечения. Провисов с запасом на любую ширину - лишние обрежет полоса.
 * С reduced motion лампочки горят ровно.
 */
export const Garland = () => {
  const isHoliday = useHoliday()

  if (!isHoliday) return null

  return (
    <div className={styles.garland} aria-hidden>
      {Array.from({ length: GARLAND_BULBS }, (_, index) => (
        <span key={index} className={styles.swag}>
          <span className={styles.bulb} />
        </span>
      ))}
    </div>
  )
}
