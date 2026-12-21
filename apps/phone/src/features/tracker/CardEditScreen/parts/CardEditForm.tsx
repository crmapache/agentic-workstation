import { useTranslation } from 'react-i18next'

import type { TrackerCardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Switch } from '@agentic-workstation/ui/Switch'

import type { CardEditRoute } from '../CardEditScreen.hooks'
import { useCardForm } from '../CardEditScreen.hooks'
import styles from '../CardEditScreen.module.scss'
import { isLocked } from '../CardEditScreen.utils'
import { Screen } from '../../../../shell/Screen/Screen'
import { CardTexts } from './CardTexts'
import { DueFields } from './DueFields'
import { PriorityField } from './PriorityField'

/**
 * Поля карточки: тексты, срок, приоритет и «в работе». У закрытой (сценарий в очереди или сделал
 * её) срок и приоритет погашены, как в форме окна; почему - строкой сверху.
 */
export const CardEditForm = ({
  route,
  card,
  subtitle,
}: {
  route: CardEditRoute
  card: TrackerCardWire | null
  subtitle: string
}) => {
  const { t } = useTranslation()
  const screen = useCardForm(route, card)
  const { form, update } = screen
  const locked = card !== null && isLocked(card)

  return (
    <Screen
      title={t(screen.isNew ? 'cardEdit.newTitle' : 'cardEdit.editTitle')}
      subtitle={subtitle}
      agentId={route.agentId}
      footer={
        <Button
          size="touch"
          variant="primary"
          disabled={!screen.canSave}
          onClick={() => void screen.handleSave()}>
          {t(screen.isNew ? 'cardEdit.add' : 'cardEdit.save')}
        </Button>
      }>
      <div className={styles.form}>
        {locked && card.lock && (
          <Notice tone="neutral" role="note">
            {t(`cardEdit.locked.${card.lock}`)}
          </Notice>
        )}
        <CardTexts form={form} exact={screen.exact} onChange={update} />
        <DueFields form={form} disabled={locked} onChange={update} />
        <PriorityField
          value={form.priority}
          disabled={locked}
          onChange={(priority) => update({ priority })}
        />
        <Switch
          label={t('cardEdit.doing')}
          description={t('cardEdit.doingHint')}
          checked={form.doing}
          onChange={(doing) => update({ doing })}
        />
      </div>
    </Screen>
  )
}
