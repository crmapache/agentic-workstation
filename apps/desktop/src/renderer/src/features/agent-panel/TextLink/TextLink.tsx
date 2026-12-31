import type { KeyboardEvent } from 'react'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from './TextLink.module.scss'
import type { TextLinkProps } from './TextLink.types'

/**
 * Ссылка на своё в тексте чата: номер карточки (CardLink), адрес IDE (IdeLink). В подсказке - его
 * название: видно, о чём ссылка, не уходя из чата. Не <button>, а роль: такую ссылку выделяют мышью и
 * цитируют, а текст кнопки браузер выделять не даёт. Файл открывает PathLink, сайт - <a>.
 */
export const TextLink = ({ title, action, onOpen, children }: TextLinkProps) => {
  // Нажатие, которым кончилось выделение, - это выделение, а не переход.
  const handleClick = () => {
    if (window.getSelection()?.isCollapsed === false) return
    onOpen()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onOpen()
  }

  return (
    <Tooltip label={title} inline>
      <span
        role="button"
        tabIndex={0}
        aria-description={action}
        className={styles.textLink}
        onClick={handleClick}
        onKeyDown={handleKeyDown}>
        {children}
      </span>
    </Tooltip>
  )
}
