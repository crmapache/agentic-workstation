import { useState } from 'react'
import { Bot } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { DropdownButton } from '@agentic-workstation/ui/DropdownButton'
import { ICON_SCALE } from '@agentic-workstation/ui/Icon.constants'
import { MenuChevron } from '@agentic-workstation/ui/MenuChevron'
import { SelectField } from '@agentic-workstation/ui/SelectField'

import { SELECT_SAMPLES } from '../ComponentsView.constants'
import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Образец стрелки списка (ADR 0235): стрелка сама по себе закрытой и открытой и кнопки, у которых
 * она стоит, рядами по размеру - нажатие открывает и закрывает, видно смену стрелок гашением и
 * масштабом.
 */
export const MenuChevronSpecimen = () => {
  const { t } = useTranslation('showcase')
  const [open, setOpen] = useState(false)

  const handleToggle = () => setOpen((value) => !value)

  return (
    <Specimen label={t('specimens.menuChevron')} layout="column">
      <div className={styles.controlRow}>
        <MenuChevron expanded={false} size={ICON_SCALE.xs} />
        <MenuChevron expanded size={ICON_SCALE.xs} />
      </div>
      <DropdownButton
        label={SELECT_SAMPLES[0]}
        menuLabel={t('samples.menuChevronOpen')}
        aria-expanded={open}
        onClick={handleToggle}
      />
      <div className={styles.controlRow}>
        <DropdownButton
          size="sm"
          label={SELECT_SAMPLES[1]}
          menuLabel={t('samples.menuChevronOpen')}
          aria-expanded={open}
          onClick={handleToggle}
        />
        <Button size="sm" icon={Bot} menu aria-expanded={open} onClick={handleToggle}>
          {t('samples.setUpWithAi')}
        </Button>
      </div>
      <SelectField
        label={t('samples.selectLabel')}
        hideLabel
        value={SELECT_SAMPLES[2] ?? null}
        aria-expanded={open}
        onClick={handleToggle}
      />
    </Specimen>
  )
}
