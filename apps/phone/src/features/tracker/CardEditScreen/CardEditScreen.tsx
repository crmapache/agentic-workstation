import { FileX } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { CommandError } from '../../../state/command-error'
import { useTrackerCard, useTrackerBoard } from '../../../state/planning.queries'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import type { CardEditRoute } from './CardEditScreen.hooks'
import { CardEditForm } from './parts/CardEditForm'

/** Колонка доски по id: её название - подписью формы новой карточки. */
const groupTitleOf = (board: ReturnType<typeof useTrackerBoard>['data'], groupId: string) =>
  board?.projects
    .flatMap((project) => project.flows.flatMap((flow) => flow.groups))
    .find((group) => group.id === groupId)?.title ?? ''

/**
 * Новая карточка в колонке или правка карточки (ADR 0259). Форма встаёт, когда карточка пришла:
 * её поля - начальные значения, и пришедшая позже версия формы не сбивает набранное.
 */
export const CardEditScreen = ({ route }: { route: CardEditRoute }) => {
  const { t } = useTranslation()
  const { agentId, projectKey } = route
  const cardId = route.name === 'cardEdit' ? route.cardId : ''
  const card = useTrackerCard(agentId, projectKey, cardId)
  const board = useTrackerBoard(agentId, projectKey)

  if (route.name === 'cardNew') {
    return (
      <CardEditForm
        route={route}
        card={null}
        subtitle={t('cardEdit.inGroup', { group: groupTitleOf(board.data, route.groupId) })}
      />
    )
  }

  if (card.data) {
    return (
      <CardEditForm
        key={card.data.id}
        route={route}
        card={card.data}
        subtitle={card.data.place.group}
      />
    )
  }

  const gone = card.error instanceof CommandError && card.error.code === 'notFound'

  return (
    <Screen title={t('cardEdit.editTitle')} agentId={agentId}>
      {!card.isError && <LinkWait agentId={agentId} label={t('tracker.loading')} />}
      {gone && <EmptyState icon={FileX} title={t('tracker.cardGone')} />}
      {card.isError && !gone && (
        <LoadFailed error={card.error} onRetry={() => void card.refetch()} />
      )}
    </Screen>
  )
}
