import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { FileIcon } from '@agentic-workstation/ui/FileIcon'

import { FILE_ICON_TINTED_SAMPLES } from '../ComponentsView.constants'
import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'
import { splitPath } from '../../../../lib/path.utils'

/**
 * Иконки файлов в цветной плашке (tone="inherit", ADR 0221): линии - тоном плашки, как у
 * вложений сообщения. Плашки справочного тона, как у вложений, последняя - акцентом: тон
 * иконка берёт любой.
 */
export const FileIconToneSpecimen = () => {
  const { t } = useTranslation('showcase')

  return (
    <Specimen wide label={t('specimens.fileIconsTinted')}>
      {FILE_ICON_TINTED_SAMPLES.map(({ path, kind }, index) => {
        const { name } = splitPath(path)

        return (
          <span
            key={path}
            className={clsx(
              styles.tintedFileSample,
              index === FILE_ICON_TINTED_SAMPLES.length - 1 && styles.accentPlaque,
            )}>
            <FileIcon path={path} kind={kind} size="sm" tone="inherit" />
            <span className={styles.tintedFileName} data-case={letterCase(name)}>
              {name}
            </span>
          </span>
        )
      })}
    </Specimen>
  )
}
