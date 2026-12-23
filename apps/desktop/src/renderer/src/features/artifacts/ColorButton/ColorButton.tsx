import { useTranslation } from 'react-i18next'

import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { swatchOf, paletteOf, paletteName } from '../artifacts.utils'
import { PalettePicker } from '../PalettePicker/PalettePicker'
import { artifactActions } from '../../../state/artifacts.queries'
import styles from './ColorButton.module.scss'
import type { ColorButtonProps } from './ColorButton.types'

/** Цвет открытой страницы: кнопка сама показывает, какой стоит, страница перетекает в новый на глазах. */
export const ColorButton = ({ card }: ColorButtonProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const palette = paletteOf(card.palette)

  return (
    <>
      <Tooltip label={t('artifacts.color')}>
        <button
          type="button"
          {...popover.triggerProps}
          className={styles.button}
          aria-label={t('artifacts.colorIs', { name: paletteName(palette) })}>
          {/* eslint-disable-next-line no-restricted-syntax -- тон палитры страницы: его держит кит, а не токены IDE */}
          <i className={styles.swatch} style={{ background: swatchOf(palette) }} />
        </button>
      </Tooltip>
      <Popover {...popover.popoverProps} width="content" placement="anchorEnd">
        {popover.isOpen && (
          <div className={styles.panel}>
            <b className={styles.name}>{paletteName(palette)}</b>
            <PalettePicker
              value={palette}
              onPick={(next) => void artifactActions.setPalette(card.id, next)}
            />
          </div>
        )}
      </Popover>
    </>
  )
}
