import type { TrackerCard } from '@shared/tracker'

/** compact - на плитке доски: длинный текст режется многоточием, целиком он в окне карточки. */
export type ObstacleListProps = { card: TrackerCard; compact?: boolean | undefined }
