import type { OpenedPage } from '../../../state/artifacts.utils'

export type PageStackProps = {
  pages: readonly OpenedPage[]
  /** Страница перед человеком; null - он на полке. */
  shown: OpenedPage | null
}
