import { FileText, MessageSquarePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Modal } from '@agentic-workstation/ui/Modal'
import { Section } from '@agentic-workstation/ui/Section'

import { KIND_ICONS, KIND_TONES } from '../harness.constants'
import { useHarnessStore } from '../harness.store'
import { nameOf, titleOf, summaryOf } from '../harness.utils'
import { useItemActions } from './ItemModal.hooks'
import styles from './ItemModal.module.scss'
import type { ItemModalProps } from './ItemModal.types'
import { noteText, inactiveText } from './ItemModal.utils'
import { ItemFacts } from './parts/ItemFacts'

/**
 * Окно элемента харнесса: суть и шаги из карточки ИИ, почему не работает в IDE и что
 * проверить, сведения (вид, уровень, когда, вес, файл) и действия - открыть файл, позвать в чате.
 */
export const ItemModal = ({ items, project }: ItemModalProps) => {
  const { t } = useTranslation()
  const openId = useHarnessStore((store) => store.openId)
  const close = useHarnessStore((store) => store.close)
  const item = items.find((one) => one.id === openId) ?? null
  const actions = useItemActions(item, project)

  if (!item) return null

  const inactive = inactiveText(item, t)

  return (
    <Modal
      open
      title={titleOf(item)}
      description={item.card ? nameOf(item) : undefined}
      icon={KIND_ICONS[item.kind]}
      iconTone={KIND_TONES[item.kind]}
      closeLabel={t('common.close')}
      onClose={close}
      footer={
        <div className={styles.footer}>
          {actions.canOpen && (
            <Button variant="secondary" icon={FileText} onClick={actions.handleOpen}>
              {t('harness.modal.open')}
            </Button>
          )}
          {actions.canChat && (
            <Button variant="secondary" icon={MessageSquarePlus} onClick={actions.handleChat}>
              {t('harness.modal.useInChat')}
            </Button>
          )}
        </div>
      }>
      <div className={styles.body}>
        <p className={styles.summary}>{summaryOf(item)}</p>
        {!item.card && <p className={styles.hint}>{t('harness.modal.noCard')}</p>}
        {inactive && <p className={styles.inactive}>{inactive}</p>}
        {item.notes.map((note) => (
          <p key={note.type} className={styles.note}>
            {noteText(note, t)}
          </p>
        ))}
        {item.card && item.card.details.length > 0 && (
          <Section size="sm" title={t('harness.modal.steps')}>
            <ul className={styles.details}>
              {item.card.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          </Section>
        )}
        <ItemFacts item={item} />
      </div>
    </Modal>
  )
}
