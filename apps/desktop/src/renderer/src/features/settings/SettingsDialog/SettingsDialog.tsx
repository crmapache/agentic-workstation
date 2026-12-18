import { Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Modal } from '@agentic-workstation/ui/Modal'
import { Tabs } from '@agentic-workstation/ui/Tabs'

import { SETTINGS_SECTION_IDS } from '../settings.constants'
import { useSettingsStore } from '../settings.store'
import { useUpdateStatus } from '../../../state/updates.queries'
import { updateView, updateOfferOf, updateMarkTone } from '../../../state/updates.utils'
import { SECTIONS } from './SettingsDialog.constants'

/**
 * Настройки IDE (⌘,, Settings… в меню программы, шестерёнка внизу левой полосы, действие
 * поиска): широкое окно во всю высоту, слева меню разделов, справа раздел - строками
 * настроек; ждёт новая версия IDE - у раздела Updates точка. Новый раздел - id в
 * SETTINGS_SECTION_IDS и строка в SECTIONS (значок и вид). Всё меняется сразу, подтверждать
 * нечего; окно под настройками не темнеет - размер текста видно на самой IDE.
 */
export const SettingsDialog = () => {
  const { t } = useTranslation()
  const isOpen = useSettingsStore((state) => state.isOpen)
  const section = useSettingsStore((state) => state.section)
  const close = useSettingsStore((state) => state.close)
  const showSection = useSettingsStore((state) => state.showSection)
  const offer = updateOfferOf(useUpdateStatus().data)
  // Новая версия ждёт - точка у Updates, как на шестерёнке: видно, куда смотреть (ADR 0239).
  const updateMark = offer
    ? { tone: updateMarkTone(offer), label: updateView(t, offer).title }
    : undefined
  const items = SETTINGS_SECTION_IDS.map((id) => ({
    id,
    icon: SECTIONS[id].icon,
    label: t(`settings.sections.${id}`),
    mark: id === 'updates' ? updateMark : undefined,
  }))
  // Смена раздела перемонтирует панель: у каждого раздела свой тип компонента.
  const { Pane } = SECTIONS[section]

  return (
    <Modal
      open={isOpen}
      size="lg"
      tall
      icon={Settings}
      title={t('settings.title')}
      backdrop="clear"
      closeLabel={t('common.close')}
      aside={
        <Tabs
          label={t('settings.sectionsLabel')}
          orientation="vertical"
          items={items}
          value={section}
          onChange={showSection}
        />
      }
      onClose={close}>
      <Pane />
    </Modal>
  )
}
