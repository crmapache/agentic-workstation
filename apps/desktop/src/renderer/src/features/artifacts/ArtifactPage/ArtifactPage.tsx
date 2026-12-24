import { PageStack } from '../PageStack/PageStack'
import styles from './ArtifactPage.module.scss'
import type { ArtifactPageProps } from './ArtifactPage.types'
import { PageHead } from './parts/PageHead'

/**
 * Открытая страница во всю середину окна: шапка с действиями, под ней сама страница. Шапка - той, что
 * перед человеком, а страницы других проектов ждут под ней спрятанными.
 */
export const ArtifactPage = ({ pages, shown }: ArtifactPageProps) => (
  <div className={styles.view} hidden={!shown}>
    {shown && <PageHead key={shown.card.id} card={shown.card} />}
    <PageStack pages={pages} shown={shown} />
  </div>
)
