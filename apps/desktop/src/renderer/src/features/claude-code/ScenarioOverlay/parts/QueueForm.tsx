import { useTranslation } from 'react-i18next'

import { answersOf, missingInputs } from '@shared/claude-scenario-rules'

import { Button } from '@amazing-ide/ui/Button'

import { useOverlayDesk } from '../ScenarioOverlay.hooks'
import type { QueueFormProps } from '../ScenarioOverlay.types'
import { queuePlace } from '../../scenarios-forms.utils'
import { namedRun, queueBehind } from '../../scenarios-queue.utils'
import { runMarks } from '../../scenarios-runs.utils'
import { useScenarioLive } from '../../scenarios.queries'
import { ScenarioOverlayCard } from '../../ScenarioOverlayCard/ScenarioOverlayCard'
import { ChoiceRows } from './ChoiceRows'
import { InputFields } from './InputFields'

/**
 * Запись в очередь (QueueForm в ACC): вопросы сценария и единственный выбор записи - ждать
 * чистого конца предыдущего или любого. Открывается всегда, даже у сценария без вопросов: этот
 * выбор и есть то, ради чего форма есть. Поставил - остался на полке: очередь набивают пачкой.
 */
export const QueueForm = ({ project, view, over }: QueueFormProps) => {
  const { t } = useTranslation()
  const { actions, close, setOver } = useOverlayDesk(project)
  const live = useScenarioLive(project).data ?? []
  const { scenario, values, afterSuccess } = over
  const isMissing = missingInputs(scenario, values).length > 0
  const asksSomething = scenario.inputs.some((input) => input.name.trim())
  const queue = view?.queue ?? null
  const place = queuePlace(
    queue?.held ?? false,
    queue?.waiting.length ?? 0,
    queueBehind(queue, live),
  )
  const note =
    place.kind === 'held'
      ? t('claudeCode.scenarios.forms.queue.held')
      : place.kind === 'ahead'
        ? t('claudeCode.scenarios.forms.queue.ahead', { count: place.count })
        : place.kind === 'behind'
          ? t('claudeCode.scenarios.forms.queue.behind', {
              name: namedRun(place.run.scenarioName, runMarks(live)[place.run.id] ?? ''),
            })
          : t('claudeCode.scenarios.forms.queue.first')
  const waits = [
    {
      id: 'success' as const,
      label: t('claudeCode.scenarios.forms.queue.afterSuccess'),
      note: t('claudeCode.scenarios.forms.queue.afterSuccessNote'),
    },
    {
      id: 'any' as const,
      label: t('claudeCode.scenarios.forms.queue.afterAny'),
      note: t('claudeCode.scenarios.forms.queue.afterAnyNote'),
    },
  ]

  const handleValues = (next: Record<string, string>) => setOver({ ...over, values: next })

  const handleWaits = (id: 'success' | 'any') =>
    setOver({ ...over, afterSuccess: id === 'success' })

  const handleQueue = () => {
    if (isMissing) return

    void actions.enqueue(scenario.id, scenario.scope, answersOf(scenario, values), afterSuccess)
    close()
  }

  return (
    <ScenarioOverlayCard
      title={t('claudeCode.scenarios.forms.queue.title')}
      subtitle={scenario.name}
      note={note}
      actions={
        <>
          <Button onClick={close}>{t('claudeCode.scenarios.forms.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={isMissing} autoFocus={!asksSomething}>
            {t('claudeCode.scenarios.forms.queue.submit')}
          </Button>
        </>
      }
      onSubmit={handleQueue}
      onClose={close}>
      <InputFields scenario={scenario} values={values} onChange={handleValues} />
      {/* Осторожный ответ сверху и выбран: цепочка работ обычно стоит на самой себе. */}
      <ChoiceRows
        label={t('claudeCode.scenarios.forms.queue.startIt')}
        items={waits}
        value={afterSuccess ? 'success' : 'any'}
        onChange={handleWaits}
      />
    </ScenarioOverlayCard>
  )
}
