import { X, Plus, Brackets } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { CardSlot } from '@shared/claude-scenarios'

import { Button } from '@amazing-ide/ui/Button'
import { IconButton } from '@amazing-ide/ui/IconButton'
import { TextField } from '@amazing-ide/ui/TextField'

import { NAME_SAMPLE } from '../ScenarioEditor.constants'
import styles from '../ScenarioEditor.module.scss'
import type { SlotRowsProps } from '../ScenarioEditor.types'
import { isBadName, slotMention } from '../ScenarioEditor.utils'
import { blankSlot } from '../../scenarios-blank.utils'

/**
 * SLOTS IT FILLS - то, что голова вписывает в промпт перед стартом карточки: имя (в промпте -
 * `[[имя]]`) и что туда положить. Слот - для того, что знает только прогон, а не для того,
 * что лежит на диске.
 */
export const SlotRows = ({ slots, onSlots }: SlotRowsProps) => {
  const { t } = useTranslation()

  const handleSlot = (slotId: string, patch: Partial<CardSlot>) =>
    onSlots((list) => list.map((slot) => (slot.id === slotId ? { ...slot, ...patch } : slot)))

  const handleRemove = (slotId: string) =>
    onSlots((list) => list.filter((slot) => slot.id !== slotId))

  const handleAdd = () => onSlots((list) => [...list, blankSlot()])

  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{t('claudeCode.scenarios.editor.card.slots')}</span>
      {slots.length === 0 && (
        <p className={styles.note}>
          {t('claudeCode.scenarios.editor.card.noSlots', { slot: slotMention(NAME_SAMPLE) })}
        </p>
      )}
      {slots.map((slot) => (
        <div key={slot.id} className={styles.row}>
          <div className={styles.slotName}>
            <TextField
              label={t('claudeCode.scenarios.editor.card.slotName')}
              hideLabel
              icon={Brackets}
              value={slot.name}
              placeholder={t('claudeCode.scenarios.editor.card.slotPlaceholder')}
              error={isBadName(slot.name) ? t('claudeCode.scenarios.editor.badName') : undefined}
              onChange={(name) => handleSlot(slot.id, { name })}
            />
          </div>
          <div className={styles.grow}>
            <TextField
              label={t('claudeCode.scenarios.editor.card.slotDescription')}
              hideLabel
              value={slot.description}
              placeholder={t('claudeCode.scenarios.editor.card.slotDescription')}
              onChange={(description) => handleSlot(slot.id, { description })}
            />
          </div>
          <IconButton
            icon={X}
            label={t('claudeCode.scenarios.editor.card.removeSlot')}
            onClick={() => handleRemove(slot.id)}
          />
        </div>
      ))}
      <div className={styles.addRow}>
        <Button size="sm" variant="secondary" icon={Plus} onClick={handleAdd}>
          {t('claudeCode.scenarios.editor.card.addSlot')}
        </Button>
      </div>
    </div>
  )
}
