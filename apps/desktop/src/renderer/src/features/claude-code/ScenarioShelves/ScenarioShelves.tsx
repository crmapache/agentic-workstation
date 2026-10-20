import { useMemo, useState } from 'react'

import { SCENARIO_SCOPES } from '@shared/claude-scenarios'
import type { ScenarioScope } from '@shared/claude-scenarios'

import { runMarks } from '../scenarios-runs.utils'
import { rowKey, isMovable, arrangementOf } from '../scenarios-shelves.utils'
import type { ShelfMove, Arrangement } from '../scenarios-shelves.utils'
import { useScenarioActions } from '../scenarios.queries'
import { useShelfActions, useShelfArrange } from './ScenarioShelves.hooks'
import styles from './ScenarioShelves.module.scss'
import type { Landed, ShelfKit, ScenarioShelvesProps } from './ScenarioShelves.types'
import { LiftedRow } from './parts/LiftedRow'
import { Shelf } from './parts/Shelf'

/**
 * Полоса сценариев хаба: две полки (Shelves.tsx в ACC) - проектная, что едет с репозиторием, и
 * личная, что идёт за человеком из проекта в проект. Строки переставляются за ручку по своей
 * полке и на соседнюю; файл на другую полку переносит главный процесс, отпущенное рисуется
 * сразу и держится до его ответа. Без папки проекта полка одна - личная.
 */
export const ScenarioShelves = ({ project, view, live }: ScenarioShelvesProps) => {
  const actions = useScenarioActions(project)
  const shelfActions = useShelfActions(project)
  const [landed, setLanded] = useState<Landed | null>(null)
  const isLanded = landed !== null && landed.over === view.scenarios
  const shown = useMemo(
    () =>
      landed && landed.over === view.scenarios ? landed.arrangement : arrangementOf(view.scenarios),
    [landed, view.scenarios],
  )
  const byKey = useMemo(
    () => new Map(view.scenarios.map((scenario) => [rowKey(scenario), scenario])),
    [view.scenarios],
  )
  const marks = useMemo(() => runMarks(live), [live])

  // Отказ приходит не всегда тем же списком: отпущенное снимается и само.
  const handleMove = (end: Arrangement, move: ShelfMove) => {
    setLanded({ over: view.scenarios, arrangement: end })
    void actions.place(move).then((ok) => {
      if (!ok) setLanded(null)
    })
  }

  const { rootRef, carried, grip, handleDragOver, handleDrop } = useShelfArrange({
    shown,
    canShare: view.canShare,
    settled: !isLanded,
    onMove: handleMove,
  })
  const scopes: readonly ScenarioScope[] = view.canShare ? SCENARIO_SCOPES : ['user']
  const lifted = carried ? byKey.get(carried.key) : undefined
  const kit: ShelfKit = {
    view,
    live,
    marks,
    actions: shelfActions,
    grip,
    movable: (key) => isMovable(shown, key, view.canShare),
  }

  return (
    <div
      ref={rootRef}
      className={styles.scenarioShelves}
      onDragOver={handleDragOver}
      onDrop={handleDrop}>
      {scopes.map((scope) => (
        <Shelf
          key={scope}
          scope={scope}
          keys={shown[scope]}
          byKey={byKey}
          carried={carried}
          slot={carried?.place.shelf === scope ? carried.place.index : null}
          kit={kit}
        />
      ))}
      {carried && lifted && <LiftedRow carried={carried} scenario={lifted} kit={kit} />}
    </div>
  )
}
