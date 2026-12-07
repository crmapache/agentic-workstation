import { Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { SECRET_MASK } from '../EntryDetails.constants'
import styles from '../EntryDetails.module.scss'
import type { SecretRowProps } from '../EntryDetails.types'
import { CopyAction } from './CopyAction'
import { DetailRow } from './DetailRow'
import { TotpValue } from './TotpValue'

/**
 * Строка секрета: точки, «глаз» открывает значение на короткое время, копия - через главный
 * процесс (буфер очистится сам). Код 2FA открывается со сроком, заметка - с переносами строк.
 */
export const SecretRow = ({
  label,
  monoLabel,
  target,
  values,
  multiline = false,
}: SecretRowProps) => {
  const { t } = useTranslation()
  const revealed = values.shown[target]

  return (
    <DetailRow
      label={label}
      monoLabel={monoLabel}
      top={multiline && revealed !== undefined}
      actions={
        <>
          <IconButton
            icon={revealed ? EyeOff : Eye}
            label={revealed ? t('vault.actions.hide') : t('vault.actions.show')}
            onClick={() => values.toggle(target)}
          />
          <CopyAction label={t('vault.actions.copy')} copy={() => values.copy(target)} />
        </>
      }>
      {!revealed ? (
        <span className={styles.mask}>{SECRET_MASK}</span>
      ) : revealed.validUntil !== null ? (
        <TotpValue code={revealed.value} validUntil={revealed.validUntil} />
      ) : (
        <span className={multiline ? styles.note : styles.secret}>{revealed.value}</span>
      )}
    </DetailRow>
  )
}
