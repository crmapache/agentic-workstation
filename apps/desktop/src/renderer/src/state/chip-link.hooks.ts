import { useRef } from 'react'

import type { DraftChip } from '@shared/message-draft'

import { copyTokens } from '../lib/draft-clipboard'
import { type ActionNotice, useActionNoticeStore } from './action-notice.store'

/**
 * «Copy link» у предмета IDE (карточка трекера, ADR 0113, уведомление, ADR 0256, встреча,
 * ADR 0258): ссылка в буфер текстом для любого места и живой чип в text/html для поля любого чата
 * IDE. Удача в угол окна не идёт (ADR 0269): её показывает отметка useCopy на самой кнопке, а пункт
 * меню молчит, как «Copy path» у файла. Отказ буфера - в угол словами failed; новое нажатие снимает
 * свой прошлый отказ, чтобы после удачного повтора он там не висел. Отдаёт, вышло ли.
 */
export const useChipLink = () => {
  const show = useActionNoticeStore((state) => state.show)
  const dismissIf = useActionNoticeStore((state) => state.dismissIf)
  const shown = useRef<ActionNotice | null>(null)

  return (chip: DraftChip, link: string, failed: string): Promise<boolean> => {
    dismissIf(shown.current)
    shown.current = null

    return copyTokens([{ kind: 'chip', chip }], link).then(
      () => true,
      () => {
        shown.current = { tone: 'danger', title: failed }
        show(shown.current)

        return false
      },
    )
  }
}
