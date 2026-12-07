import { useTranslation } from 'react-i18next'

import {
  builtInAliasesOf,
  CONNECTOR_ALIAS_MAX,
  CONNECTOR_ALIASES_MAX,
} from '@shared/connector-aliases'

import { TextField } from '@agentic-workstation/ui/TextField'

import { useAliasesDraft } from '../ConnectorsView.hooks'
import styles from '../ConnectorsView.module.scss'
import type { ConnectorPartProps } from '../ConnectorsView.types'
import { aliasProblem, connectorTitle } from '../ConnectorsView.utils'
import { useConnectors } from '../../../../state/connectors.queries'

/**
 * Свои алиасы коннектора через запятую (ADR 0152): как человек зовёт его в чате. Зашитые (CU,
 * AW) - строкой под полем, их не поменять. Сохраняется само, как описание; имя, которое уже есть
 * у другого коннектора, не записывается - поле говорит, у какого.
 */
export const ConnectorAliases = ({ connector }: ConnectorPartProps) => {
  const { t } = useTranslation()
  const { data } = useConnectors()
  const connectors = data?.connectors ?? []
  const { draft, setDraft, flush, sorted } = useAliasesDraft(connector, connectors)
  const builtIn = builtInAliasesOf(connector.kind)
  const problem = aliasProblem(sorted, connectors)
  const owner = problem?.owner
  const error = problem
    ? t(`connectors.aliases.${problem.key}`, {
        alias: problem.alias,
        connector: owner ? connectorTitle(owner, t(`connectors.kinds.${owner.kind}.short`)) : '',
        max: problem.key === 'tooLong' ? CONNECTOR_ALIAS_MAX : CONNECTOR_ALIASES_MAX,
      })
    : undefined

  return (
    <div className={styles.aliases}>
      <TextField
        label={t('connectors.aliases.label')}
        placeholder={t('connectors.aliases.placeholder')}
        value={draft}
        error={error}
        onChange={setDraft}
        onBlur={flush}
      />
      {builtIn.length > 0 && (
        <p className={styles.hint}>
          {t('connectors.aliases.builtIn', { aliases: builtIn.join(', ') })}
        </p>
      )}
    </div>
  )
}
