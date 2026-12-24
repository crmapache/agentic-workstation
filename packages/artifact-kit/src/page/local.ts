import '../styles/index.css'

import { mountPage } from '../runtime/mount.ts'
import { fileUrl } from './messages.ts'
import type { IdePageData } from './messages.ts'

/**
 * Страница в браузере автора (ADR 0283): её отдаёт сама IDE с этого же компьютера, никуда не выкладывая.
 * Комментариев здесь нет - они в IDE и на публичной странице.
 */
const answer = await fetch('page.json')
if (answer.ok) {
  const { key, doc, info, lang } = (await answer.json()) as IdePageData
  mountPage({ key, doc, info, urlOf: fileUrl, lang, comments: null, isGuest: false })
}
