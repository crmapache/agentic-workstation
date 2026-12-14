import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import { useDiscardGuard } from '../../../state/discard-guard.store'

/**
 * Вопрос перед тем, как потерять правки, которые не дошли до диска (файл поменяли рядом,
 * удалили, не дали записать, файл за проектом): закрыть вкладку, проект, окно, выйти,
 * поставить обновление. Согласие - правки пропадут, отмена - всё остаётся как было, с
 * вопросом над кодом. Стоит в раскладке окна: спросить могут, и пока редактор не открыт.
 */
export const DiscardDialog = () => {
  const { t } = useTranslation()
  const request = useDiscardGuard((state) => state.request)
  const settle = useDiscardGuard((state) => state.settle)
  const kind = request?.kind ?? 'tabs'

  const handleCancel = () => settle(false)

  const handleConfirm = () => settle(true)

  return (
    <ConfirmDialog
      open={request !== null}
      title={t(`editor.discard.${kind}.title`)}
      note={t('editor.discard.text', { count: request?.count ?? 0, name: request?.name ?? '' })}
      cancelLabel={t('editor.discard.cancel')}
      confirmLabel={t(`editor.discard.${kind}.confirm`)}
      onConfirm={handleConfirm}
      onClose={handleCancel}
    />
  )
}
