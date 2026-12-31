import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../IdeLink.module.scss'
import type { PlaceTextProps } from '../IdeLink.types'
import { TextLink } from '../../TextLink/TextLink'

/**
 * Адрес с тем, что по нему нашлось. Пропавший предмет зачёркнут, а подсказка говорит почему: адрес,
 * который молча не нажимается, выглядит поломкой.
 */
export const PlaceText = ({ place, children }: PlaceTextProps) => {
  if (!place) return children

  if (place.state === 'open') {
    return (
      <TextLink title={place.title} action={place.action} onOpen={place.open}>
        {children}
      </TextLink>
    )
  }

  return (
    <Tooltip label={place.title} inline>
      <span className={place.state === 'gone' ? styles.gone : undefined}>{children}</span>
    </Tooltip>
  )
}
