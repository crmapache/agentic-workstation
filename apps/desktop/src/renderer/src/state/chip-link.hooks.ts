import type { DraftChip } from '@shared/message-draft'

import { copyTokens } from '../lib/draft-clipboard'
import { useActionNoticeStore } from './action-notice.store'

/** Слова итога: скопировано и не вышло - у каждого предмета свои. */
export type ChipLinkWords = { copied: string; notCopied: string }

/**
 * «Copy link» у предмета IDE (карточка трекера, ADR 0113, уведомление, ADR 0256): ссылка в буфер
 * текстом для любого места и живой чип в text/html для поля любого чата IDE; итог - в углу окна.
 * Отдаёт, вышло ли: кнопке, которой мало угла (он за размытым фоном окна), - отметка useCopy.
 */
export const useChipLink = () => {
  const notify = useActionNoticeStore((state) => state.show)

  return (chip: DraftChip, link: string, words: ChipLinkWords): Promise<boolean> =>
    copyTokens([{ kind: 'chip', chip }], link).then(
      () => {
        notify({ tone: 'success', title: words.copied })

        return true
      },
      () => {
        notify({ tone: 'danger', title: words.notCopied })

        return false
      },
    )
}
