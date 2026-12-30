import { isCanvas } from '@shared/artifacts'

import { CanvasFrame } from '../CanvasFrame/CanvasFrame'
import { PageFrame } from '../PageFrame/PageFrame'
import type { PageStackProps } from './PageStack.types'

/**
 * Открытые страницы всех проектов стопкой (ADR 0287): видна одна, остальные спрятаны живыми. Ушёл в другой
 * проект и вернулся - прокрутка, вкладки страницы и начатый комментарий на месте, ничего не грузится.
 */
export const PageStack = ({ pages, shown }: PageStackProps) =>
  pages.map(({ projectPath, card, commentsAsk, version, width }) => {
    const place = { card, version, isShown: projectPath === shown?.projectPath }
    const key = `${projectPath}\n${card.id}`

    return isCanvas(card) ? (
      <CanvasFrame key={key} {...place} width={width} />
    ) : (
      <PageFrame key={key} {...place} commentsAsk={commentsAsk} />
    )
  })
