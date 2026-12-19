import { useMemo } from 'react'

import type { FileLinkProps } from '../Markdown.types'
import { readLinkPath } from '../../link-paths.utils'
import { PathLink } from '../../PathLink/PathLink'

/**
 * Ссылка Markdown на файл - `[Arena.xlsx](/Users/…/Arena.xlsx)`: подпись остаётся текстом
 * ссылки, нажатие открывает файл в IDE (вне проекта - вкладкой или системой), как путь в тексте.
 * Так Codex называет файлы своих ответов (ADR 0250). Адрес не путь (почта, своя схема) - просто
 * подпись, как раньше.
 */
export const FileLink = ({ href, children }: FileLinkProps) => {
  const path = useMemo(() => readLinkPath(href), [href])

  if (!path) return children

  return (
    <PathLink request={path.request} folder={path.folder}>
      {children}
    </PathLink>
  )
}
