import clsx from 'clsx'

import styles from './ProgressBar.module.scss'
import type { ProgressBarProps } from './ProgressBar.types'

/**
 * Тонкая полоса прогресса: скачивание обновления, клонирование, занятый контекст
 * разговора. Доля известна - полоса; если нет, на короткое ожидание лучше текст «…ing», а
 * бегущий отрезок (без value) - только на долгое. Тон предупреждает, что запас кончается.
 * steps - ход по шагам: кусок на шаг тоном его состояния (очередь сценариев).
 */
export const ProgressBar = ({ value, label, tone = 'accent', steps }: ProgressBarProps) =>
  steps ? (
    <span role="img" aria-label={label} className={styles.steps}>
      {steps.map((step) => (
        <span key={step.key} className={styles.step} data-tone={step.tone} />
      ))}
    </span>
  ) : value === undefined ? (
    // Своя дорожка, а не <progress> без value: вид неопределённого нативного браузер
    // рисует по-своему, и плоской заливкой тона его не сделать.
    <span role="progressbar" aria-label={label} className={clsx(styles.progressBar, styles[tone])}>
      <span className={styles.sweep} />
    </span>
  ) : (
    <progress
      aria-label={label}
      className={clsx(styles.progressBar, styles[tone])}
      value={Math.min(1, Math.max(0, value))}
      max={1}
    />
  )
