import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { expandChip, removeChip } from '../field-chips'
import { chipPicture } from '../picture.utils'
import { DraftChipView } from '../DraftChipView/DraftChipView'
import type { FieldChipsProps } from './FieldChips.types'

/**
 * Внутренности чипов поля (сообщения и своего ответа на вопрос) - порталами в их узлы: сам узел - простой DOM внутри
 * contentEditable, а подпись, иконка, подсказка (у картинки - превью) и кнопки - нашими
 * компонентами. Клик по картинке в поле ничего не открывает: он ставит каретку. Чип
 * «продолжить» объясняет под курсором, откуда он взялся.
 * Крестик и «развернуть» идут той же дорогой, что Backspace: событием input поля.
 */
export const FieldChips = ({ registry, fieldRef }: FieldChipsProps) => {
  const { t } = useTranslation()
  const chips = useSyncExternalStore(registry.subscribe, registry.snapshot)

  const remove = (node: HTMLElement) => () => {
    const root = fieldRef.current

    if (root) removeChip(root, node, registry)
  }

  const expand = (node: HTMLElement, text: string) => () => {
    const root = fieldRef.current

    if (root) expandChip(root, node, text)
  }

  return chips.map(({ id, node, chip }) =>
    createPortal(
      <DraftChipView
        chip={chip}
        picture={chipPicture(chip)}
        // Чип «продолжить» IDE кладёт сама (ADR 0165): под курсором - откуда он и что с ним делать.
        hint={chip.kind === 'continue' ? t('agentPanel.chips.continueHint') : undefined}
        onRemove={remove(node)}
        onExpand={chip.kind === 'paste' ? expand(node, chip.text ?? '') : undefined}
      />,
      node,
      id,
    ),
  )
}
