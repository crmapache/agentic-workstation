import type { HubBandProps } from '../ScenariosHub.types'
import { ScenarioQueueBand } from '../../ScenarioQueueBand/ScenarioQueueBand'
import { ScenarioRuns } from '../../ScenarioRuns/ScenarioRuns'
import { ScenarioScheduleBand } from '../../ScenarioScheduleBand/ScenarioScheduleBand'
import { ScenarioShelves } from '../../ScenarioShelves/ScenarioShelves'

/** Содержимое выбранной полосы хаба: полки, прогоны, очередь или часы. */
export const HubBand = ({ project, band, view, live }: HubBandProps) => {
  if (band === 'scenarios') return <ScenarioShelves project={project} view={view} live={live} />
  if (band === 'runs') return <ScenarioRuns project={project} view={view} live={live} />
  if (band === 'queue') return <ScenarioQueueBand project={project} view={view} live={live} />

  return <ScenarioScheduleBand project={project} view={view} />
}
