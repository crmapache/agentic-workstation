import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import type { StartsInProps } from '../Capsule.types'

/** Отсчёт сменяет секунду без отставания: он смотрит на часы чаще, чем меняется. */
const TICK_MS = 200

/**
 * Через сколько ИИ начнёт сам, если за компьютером никого нет (ADR 0322). Новый отсчёт - новый
 * элемент (key): часы прежнего показали бы на миг чужое число.
 */
export const StartsIn = ({ startsAt }: StartsInProps) => {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)

    return () => clearInterval(timer)
  }, [])

  const seconds = Math.max(1, Math.ceil((startsAt - now) / 1000))

  return <>{t('computer.capsule.permit.startsIn', { seconds })}</>
}
