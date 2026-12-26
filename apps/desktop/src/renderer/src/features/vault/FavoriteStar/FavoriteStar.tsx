import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import type { FavoriteStarProps } from './FavoriteStar.types'

/** Звезда избранного - одна на плитке и в шапке окна записи: нажатие ставит её или снимает. */
export const FavoriteStar = ({ favorite, onChange }: FavoriteStarProps) => {
  const { t } = useTranslation()

  return (
    <IconButton
      icon={Star}
      size="sm"
      variant="favorite"
      active={favorite}
      label={favorite ? t('vault.favorite.remove') : t('vault.favorite.add')}
      onClick={() => onChange(!favorite)}
    />
  )
}
