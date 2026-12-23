import { useTranslation } from 'react-i18next'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'
import { PALETTES } from '@agentic-workstation/artifact-kit/schema/plain'

import { swatchOf, paletteName } from '../artifacts.utils'
import styles from './PalettePicker.module.scss'
import type { PalettePickerProps } from './PalettePicker.types'

/** Цвет страницы: семь палитр кружками - одна и та же строка в новом артефакте, меню и на странице. */
export const PalettePicker = ({ value, onPick }: PalettePickerProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.palettes} role="radiogroup" aria-label={t('artifacts.color')}>
      {PALETTES.map((palette) => (
        <Tooltip key={palette} label={paletteName(palette)}>
          <button
            type="button"
            role="radio"
            aria-checked={palette === value}
            aria-label={paletteName(palette)}
            className={styles.option}
            onClick={() => onPick(palette)}>
            {/* eslint-disable-next-line no-restricted-syntax -- тон палитры страницы: его держит кит, а не токены IDE */}
            <i className={styles.swatch} style={{ background: swatchOf(palette) }} />
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
