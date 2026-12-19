import { Bell, Workflow, ArrowDown, Settings2, CalendarDays, CalendarClock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Счётчик на кнопке-значке (IconButton count, ADR 0217): виды полосы с числом ждущего - обычный,
 * выбранный, позвавший и «9+», и кнопка «вниз» в стекле, как в ленте разговора. Точка без числа
 * (mark, ADR 0251) - новое и сбой, как у кнопки меню панели при новой версии CLI.
 */
export const CounterSpecimen = () => {
  const { t } = useTranslation('showcase')

  return (
    <Specimen label={t('specimens.counter')}>
      <IconButton icon={Workflow} label={t('samples.counterScenarios')} count={1} />
      <IconButton icon={CalendarDays} label={t('samples.counterCalendar')} count={2} active />
      <IconButton icon={Bell} label={t('samples.counterNotifications')} count={5} />
      <IconButton icon={CalendarClock} label={t('samples.counterTasks')} count={12} />
      <IconButton
        icon={Workflow}
        label={t('samples.counterCall')}
        count={3}
        call="attention"
        callSince={800}
      />
      <IconButton icon={Settings2} label={t('samples.markNew')} mark="accent" />
      <IconButton icon={Settings2} label={t('samples.markFailed')} mark="danger" />
      <span className={styles.jumpSample}>
        <IconButton icon={ArrowDown} label={t('samples.counterJump')} count={3} />
      </span>
    </Specimen>
  )
}
