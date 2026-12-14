import { X, Search, WholeWord, CaseSensitive } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Spinner } from '@agentic-workstation/ui/Spinner'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../SearchWindow.module.scss'
import type { SearchFieldProps } from '../SearchWindow.types'
import { keepFocus } from '../SearchWindow.utils'
import { SEARCH_KEYS } from '../../search.constants'
import { shortcutLabel } from '../../../../lib/keys'

/**
 * Поле набранного запроса - общее поле поиска (TextField с лупой): текст, кольцо запроса в
 * пути, крестик (пока есть что стирать) и два переключателя Find in Files - регистр и целое
 * слово. Переключатели стоят в конце, крестик и кольцо их не двигают.
 */
export const SearchField = ({
  inputRef,
  query,
  isLoading,
  matchCase,
  wholeWords,
  onQuery,
  onMatchCase,
  onWholeWords,
}: SearchFieldProps) => {
  const { t } = useTranslation()

  const handleClear = () => {
    onQuery('')
    inputRef.current?.focus()
  }

  return (
    <div className={styles.field}>
      <TextField
        ref={inputRef}
        label={t('agentPanel.search.title')}
        hideLabel
        icon={Search}
        value={query}
        placeholder={t('agentPanel.search.placeholder')}
        trailing={
          <>
            {isLoading && <Spinner tone="neutral" />}
            {query && (
              <IconButton
                icon={X}
                size="sm"
                label={t('agentPanel.search.clear')}
                onMouseDown={keepFocus}
                onClick={handleClear}
              />
            )}
            <IconButton
              icon={CaseSensitive}
              size="sm"
              label={t('agentPanel.search.withKey', {
                label: t('agentPanel.search.matchCase'),
                keys: shortcutLabel(SEARCH_KEYS.matchCase.join('')),
              })}
              active={matchCase}
              onMouseDown={keepFocus}
              onClick={onMatchCase}
            />
            <IconButton
              icon={WholeWord}
              size="sm"
              label={t('agentPanel.search.withKey', {
                label: t('agentPanel.search.wholeWords'),
                keys: shortcutLabel(SEARCH_KEYS.wholeWords.join('')),
              })}
              active={wholeWords}
              onMouseDown={keepFocus}
              onClick={onWholeWords}
            />
          </>
        }
        onChange={onQuery}
      />
    </div>
  )
}
