import { useScenariosHub } from '../scenarios.store'
import type { ScenarioOverlayProps } from './ScenarioOverlay.types'
import { ConfirmScenario } from './parts/ConfirmScenario'
import { HubHelp } from './parts/HubHelp'
import { NewScenarioForm } from './parts/NewScenarioForm'
import { QueueForm } from './parts/QueueForm'
import { StartForm } from './parts/StartForm'
import { WhenForm } from './parts/WhenForm'

/**
 * Формы хаба поверх него (Overlay в ACC): что открыто, решает hub.over из стора, форма закрывается
 * его же сбросом. Форма внутри списка толкала бы список под рукой, а «новый сценарий» держит экран
 * минутами - на своём слое под ней ничего не двигается. Встаёт поверх ближайшего родителя с
 * position: relative (корень хаба); вопросы перед необратимым - модальным Dialog.
 */
export const ScenarioOverlay = ({ project, view }: ScenarioOverlayProps) => {
  const { over } = useScenariosHub(project.rootPath)

  if (over.kind === 'new')
    return <NewScenarioForm project={project} canShare={view?.canShare !== false} />
  if (over.kind === 'start') return <StartForm project={project} over={over} />
  if (over.kind === 'queue') return <QueueForm project={project} view={view} over={over} />
  if (over.kind === 'when') return <WhenForm project={project} over={over} />
  if (over.kind === 'help') return <HubHelp project={project} />
  if (over.kind === 'confirm')
    return (
      <ConfirmScenario
        project={project}
        what={over.what}
        waiting={view?.queue.waiting.length ?? 0}
      />
    )

  return null
}
