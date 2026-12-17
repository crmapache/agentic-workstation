import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import type { RoadStopProps } from '../ScenarioRoadmap.types'
import { stopLook } from '../../scenarios-road.utils'
import { ScenarioStop } from '../../ScenarioStop/ScenarioStop'

/**
 * Остановка дороги - кружок ScenarioStop (сделанная - галочка, упавшая - крестик, впереди -
 * номер, текущая - в кольце), а имя карточки - в подсказке.
 */
export const RoadStop = ({ stop, index, isHere, mood }: RoadStopProps) => (
  <Tooltip label={stop.title || String(index + 1)}>
    <ScenarioStop look={stopLook(stop.state)} number={index + 1} here={isHere ? mood : undefined} />
  </Tooltip>
)
