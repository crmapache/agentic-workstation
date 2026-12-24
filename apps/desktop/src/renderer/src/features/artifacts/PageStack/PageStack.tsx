import { PageFrame } from '../PageFrame/PageFrame'
import type { PageStackProps } from './PageStack.types'

/**
 * Открытые страницы всех проектов стопкой (ADR 0287): видна одна, остальные спрятаны живыми. Ушёл в другой
 * проект и вернулся - прокрутка, вкладки страницы и начатый комментарий на месте, ничего не грузится.
 */
export const PageStack = ({ pages, shown }: PageStackProps) =>
  pages.map(({ projectPath, card, commentsAsk }) => (
    <PageFrame
      key={`${projectPath}\n${card.id}`}
      card={card}
      commentsAsk={commentsAsk}
      isShown={projectPath === shown?.projectPath}
    />
  ))
