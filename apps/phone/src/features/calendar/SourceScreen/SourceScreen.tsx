import { CalendarX2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { NEW_SOURCE } from '../../../lib/planning-routes'
import type { RouteOf } from '../../../lib/route.types'
import { useCalendarSources } from '../../../state/planning-edit.queries'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import { SourceForm } from './parts/SourceForm'

/**
 * Источник календаря по адресу (ADR 0259): форма встаёт, когда список пришёл. Пришедшая позже
 * версия (синк идёт) форму не пересобирает - набранное не теряется, а ход синка виден у кнопки.
 */
export const SourceScreen = ({ route }: { route: RouteOf<'calendarSource'> }) => {
  const { t } = useTranslation()
  const { agentId, sourceId } = route
  const query = useCalendarSources(agentId)
  const data = query.data
  const isNew = sourceId === NEW_SOURCE
  const source = data?.sources.find((one) => one.id === sourceId) ?? null

  if (data && (isNew || source)) {
    return (
      <SourceForm
        key={sourceId}
        agentId={agentId}
        source={source}
        options={data.options}
        sources={data.sources}
        vault={data.vault}
      />
    )
  }

  return (
    <Screen title={t('calendarSources.form.editTitle')} agentId={agentId}>
      {!data && !query.isError && <LinkWait agentId={agentId} label={t('calendar.loading')} />}
      {query.isError && !data && (
        <LoadFailed error={query.error} onRetry={() => void query.refetch()} />
      )}
      {data && <EmptyState icon={CalendarX2} title={t('errors.refusedBecause.not-found')} />}
    </Screen>
  )
}
