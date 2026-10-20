import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { RemoteView } from '@shared/remote'

import { TextField } from '@amazing-ide/ui/TextField'

import styles from '../RemoteScreen.module.scss'
import { useRemoteActions } from '../../remote.queries'

/**
 * Адрес релея: пусто - публичный. Уходит по Enter и при уходе из поля; не wss:// -
 * отказ главного процесса словами под полем, а не тихо ослабленное шифрование.
 * Черновик поля - своё состояние: экран перерисовывают ключом при смене адреса.
 */
export const RelayField = ({ view }: { view: RemoteView }) => {
  const { t } = useTranslation()
  const { setRelay } = useRemoteActions()
  const [draft, setDraft] = useState(view.relay)
  const [refused, setRefused] = useState(false)

  const handleCommit = () => {
    if (draft.trim() === view.relay) return

    void setRelay(draft).then((ok) => setRefused(!ok))
  }

  const handleChange = (value: string) => {
    setDraft(value)
    setRefused(false)
  }

  return (
    <div className={styles.field}>
      <TextField
        label={t('claudeCode.remote.relayAddress')}
        value={draft}
        spellCheck={false}
        placeholder={view.defaultRelay}
        error={refused ? t('claudeCode.remote.relayRefused') : undefined}
        onChange={handleChange}
        onBlur={handleCommit}
        onKeyDown={(event) => event.key === 'Enter' && handleCommit()}
      />
      <span className={styles.note}>{t('claudeCode.remote.relayNote')}</span>
    </div>
  )
}
