import { useTranslation } from 'react-i18next'

import { SURFACE_LAYERS } from '../FoundationsView.constants'
import styles from '../FoundationsView.module.scss'
import type { SurfaceLayer } from '../FoundationsView.types'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Слои поверхностей вида середины (ADR 0223): на странице лист раздела светлее неё, с полосой
 * шапки, на листе - утопленная шапка столбца темнее листа и плитка светлее него. Три тона идут в
 * разные стороны, и шапку столбца не спутать ни с листом, ни с плиткой (доска трекера).
 */
export const SurfaceLayers = () => {
  const { t } = useTranslation('showcase')

  const nameOf = (layer: SurfaceLayer) => `${t(`layers.${layer}`)} · ${SURFACE_LAYERS[layer]}`

  return (
    <Specimen label={t('groups.layers')} wide>
      <div className={styles.layerPage}>
        <span className={styles.layerName}>{nameOf('page')}</span>
        <div className={styles.layerSheet}>
          <div className={styles.layerSheetHead}>
            <span className={styles.layerName}>{nameOf('sheet')}</span>
          </div>
          <div className={styles.layerSheetBody}>
            <div className={styles.layerPlate}>
              <span className={styles.layerName}>{nameOf('plate')}</span>
            </div>
            <div className={styles.layerTile}>
              <span className={styles.layerName}>{nameOf('tile')}</span>
            </div>
          </div>
        </div>
      </div>
    </Specimen>
  )
}
