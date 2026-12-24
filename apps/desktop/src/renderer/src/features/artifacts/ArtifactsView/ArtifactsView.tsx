import { ArtifactPage } from '../ArtifactPage/ArtifactPage'
import { useOpenedPages } from '../../../state/artifacts.queries'
import { ShelfPane } from './parts/ShelfPane'

/**
 * Артефакты проекта (ADR 0278, 0282) - страницы, которые ИИ сделал из его разговоров: полка или открытая
 * с неё страница. Обе остаются смонтированными (ADR 0287): вернулся - стоит там, где оставил.
 */
export const ArtifactsView = () => {
  const { pages, shown } = useOpenedPages()

  return (
    <>
      <ShelfPane isShown={shown === null} />
      <ArtifactPage pages={pages} shown={shown} />
    </>
  )
}
