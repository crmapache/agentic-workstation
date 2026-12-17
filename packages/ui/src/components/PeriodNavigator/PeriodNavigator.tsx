import { ChevronLeft, ChevronRight } from 'lucide-react'

import { Button } from '../Button/Button'
import { DatePicker } from '../DatePicker/DatePicker'
import { DropdownButton } from '../DropdownButton/DropdownButton'
import { IconButton } from '../IconButton/IconButton'
import { Popover } from '../Popover/Popover'
import { usePopover } from '../Popover/Popover.hooks'
import styles from './PeriodNavigator.module.scss'
import type { PeriodNavigatorProps } from './PeriodNavigator.types'

/**
 * Листание периода (неделя календаря, 7 дней статистики): «Today», стрелки парой и период -
 * самая заметная подпись ряда, по нажатию календарь месяца (DatePicker). Стрелки слева от
 * подписи, а не вокруг неё: подпись меняет длину («Dec 14 - Dec 20», «Tue, Dec 15, 2026»), и
 * правая стрелка уезжала из-под руки. «Today» стоит всегда - ряд не перестраивается, когда
 * уходят с сегодняшнего периода; пока сегодня на экране, она серая. Все кнопки - md, как подпись
 * периода: у «Today» sm подписи стояли на разных базовых линиях (ADR 0218).
 */
export const PeriodNavigator = ({
  label,
  pickLabel,
  todayLabel,
  previousLabel,
  nextLabel,
  atToday = false,
  hasPrevious = true,
  hasNext = true,
  onToday,
  onStep,
  onPick,
  ...picker
}: PeriodNavigatorProps) => {
  const popover = usePopover()

  const handlePick = (day: number) => {
    popover.close()
    onPick(day)
  }

  return (
    <div className={styles.periodNavigator}>
      <Button variant="secondary" size="md" disabled={atToday} onClick={onToday}>
        {todayLabel}
      </Button>
      <div className={styles.steps}>
        <IconButton
          icon={ChevronLeft}
          label={previousLabel}
          size="md"
          disabled={!hasPrevious}
          onClick={() => onStep(-1)}
        />
        <IconButton
          icon={ChevronRight}
          label={nextLabel}
          size="md"
          disabled={!hasNext}
          onClick={() => onStep(1)}
        />
      </div>
      <DropdownButton {...popover.triggerProps} label={label} menuLabel={pickLabel} />
      <Popover {...popover.popoverProps}>
        {popover.isOpen && <DatePicker {...picker} autoFocus onChange={handlePick} />}
      </Popover>
    </div>
  )
}
