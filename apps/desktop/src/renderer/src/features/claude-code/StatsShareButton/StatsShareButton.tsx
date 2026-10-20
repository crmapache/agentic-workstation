import { Check, Share, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'

import { POSTER_SKIP } from '../stats.constants'
import { useShare } from './StatsShareButton.hooks'
import type { StatsShareButtonProps } from './StatsShareButton.types'

/**
 * Сохранить картинкой весь экран статистики или одну ачивку - в Загрузки. Сама кнопка в
 * картинку не попадает (POSTER_SKIP); после сохранения нажатие показывает файл в Finder.
 */
export const StatsShareButton = (props: StatsShareButtonProps) => {
  const { t } = useTranslation()
  const { state, share } = useShare(props)
  const icon = state === 'done' ? Check : state === 'drawing' ? LoaderCircle : Share
  const label =
    state === 'done'
      ? t('claudeCode.stats.share.saved')
      : state === 'failed'
        ? t('claudeCode.stats.share.failed')
        : props.label

  const handleClick = () => void share()

  return (
    <span {...{ [POSTER_SKIP]: '' }}>
      <IconButton
        icon={icon}
        size="sm"
        label={label}
        aria-busy={state === 'drawing'}
        onClick={handleClick}
      />
    </span>
  )
}
