import { Star, Heart, Coffee, Share2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { FEEDBACK_LINKS } from '@shared/claude-feedback'

import { IconButton } from '@amazing-ide/ui/IconButton'
import { Menu } from '@amazing-ide/ui/Menu'
import { MenuItem } from '@amazing-ide/ui/MenuItem'
import { Popover } from '@amazing-ide/ui/Popover'
import { usePopover } from '@amazing-ide/ui/Popover.hooks'

import { useCopy } from '../clipboard.hooks'
import { openFeedbackLink } from '../feedback.queries'
import { useNoteThanks } from '../stats.queries'

/**
 * Сердечко в конце строки под полем, как в ACC: меню способов сказать спасибо - чаевые
 * на Ko-fi, звезда на GitHub, фраза со ссылкой для друзей. Звезду ставят на странице
 * репозитория: поставить её отсюда значило бы просить доступ на запись к репозиториям
 * человека. Пункта маркетплейса JetBrains у IDE нет.
 */
export const ThanksMenu = () => {
  const { t } = useTranslation()
  const popover = usePopover()
  const { isCopied, copy } = useCopy()
  // Звезда и фраза для друзей - планки ачивки «Thanks» в статистике; чаевые - нет.
  const noteThanks = useNoteThanks()

  // Пункт закрывает меню, а буфер не заглянешь: меню открывается снова со словом
  // «скопировано» - иначе висел бы вопрос, сработало ли нажатие.
  const handleShare = () => {
    copy(t('claudeCode.thanks.shareText', { url: FEEDBACK_LINKS.github }))
    noteThanks('share')
    popover.open()
  }

  const handleStar = () => {
    openFeedbackLink('github')
    noteThanks('github')
  }

  return (
    <>
      <IconButton
        {...popover.triggerProps}
        icon={Heart}
        size="sm"
        label={t('claudeCode.thanks.button')}
        tooltipPlacement="top"
      />
      <Popover {...popover.popoverProps} width="md">
        {popover.isOpen && (
          <Menu label={t('claudeCode.thanks.title')} autoFocus>
            <MenuItem
              icon={Coffee}
              label={t('claudeCode.thanks.tip')}
              description={t('claudeCode.thanks.tipSub')}
              onSelect={() => openFeedbackLink('tip')}
            />
            <MenuItem
              icon={Star}
              label={t('claudeCode.thanks.star')}
              description={t('claudeCode.thanks.starSub')}
              onSelect={handleStar}
            />
            <MenuItem
              icon={Share2}
              label={t('claudeCode.thanks.share')}
              description={
                isCopied ? t('claudeCode.thanks.shareCopied') : t('claudeCode.thanks.shareSub')
              }
              onSelect={handleShare}
            />
          </Menu>
        )}
      </Popover>
    </>
  )
}
