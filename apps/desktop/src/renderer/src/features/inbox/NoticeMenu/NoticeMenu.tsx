import { Ellipsis } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { useNoticeTools } from './NoticeMenu.hooks'
import type { NoticeMenuProps } from './NoticeMenu.types'
import { NoticeMenuItems } from './parts/NoticeMenuItems'

/**
 * «⋯» уведомления: «в новый чат» и «Copy link» (ADR 0256). Стоит у открытого и закрытого, в ленте, в
 * окне прогона и в углу окна: сослаться чаще всего нужно на то, на что уже ответили. Меню, а не два
 * значка: рядом стоят пальцы оценки и крестик, и шесть значков подряд владелец назвал лишними (ADR
 * 0308).
 */
export const NoticeMenu = ({ item }: NoticeMenuProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const tools = useNoticeTools(item)

  return (
    <>
      <IconButton
        {...popover.triggerProps}
        icon={Ellipsis}
        size="sm"
        label={t('inbox.actions.more')}
      />
      <Popover {...popover.popoverProps} width="content" placement="anchorEnd">
        {popover.isOpen && <NoticeMenuItems {...tools} onClose={popover.close} />}
      </Popover>
    </>
  )
}
