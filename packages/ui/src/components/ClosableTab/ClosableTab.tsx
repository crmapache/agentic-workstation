import type { MouseEvent, CSSProperties } from 'react'
import clsx from 'clsx'
import { X } from 'lucide-react'

import { letterCase } from '../Badge/Badge.utils'
import { CallLight } from '../CallLight/CallLight'
import { IconButton } from '../IconButton/IconButton'
import { Tooltip } from '../Tooltip/Tooltip'
import { MIDDLE_MOUSE_BUTTON } from './ClosableTab.constants'
import { useEllipsis, useMiddleCut } from './ClosableTab.hooks'
import styles from './ClosableTab.module.scss'
import type { ClosableTabProps } from './ClosableTab.types'

/**
 * Вкладка, которую можно закрыть: открытый проект, разговор. Выбранная залита
 * графитом (tinted - тоном вкладок, плоско, и знаки на ней тем же тоном), крестик виден
 * на ней и при наведении, средняя кнопка мыши закрывает; закрывать нечего (closable) - нет и
 * крестика. Закреплённая (pinned, домашний проект) - квадрат со знаком вместо подписи, тоже без
 * крестика. В полосе разговоров (width grow)
 * растёт в свободное место и режет подпись посередине; несёт отступ форка и свет
 * позвавшей (CallLight, `calm` - замереть), справа у крестика - свои знаки (trailing). В ряду fill знак
 * слева (leading) и знаки справа подпись не сдвигают: она стоит по центру, пока есть место. Ставится в элемент с role="tablist". Вкладки-разделы - Tabs.
 */
export const ClosableTab = ({
  label,
  hint,
  active,
  closeLabel,
  closable = true,
  pinned = false,
  leading,
  trailing,
  width = 'fill',
  tinted = false,
  indent = 0,
  groupEnd = false,
  call,
  callSince,
  calm = false,
  lifted = false,
  offset,
  editor,
  ref,
  onMouseDown,
  onDoubleClick,
  onContextMenu,
  onActivate,
  onClose,
}: ClosableTabProps) => {
  const isGrow = !pinned && width === 'grow'
  const { boxRef, wholeRef, shown, isCut: isMiddleCut } = useMiddleCut(label)
  const { textRef, isCut: isEllipsed } = useEllipsis(
    label,
    hint === undefined && !pinned && !isGrow && !editor,
  )
  const isClosable = closable && !pinned
  // Подсказка без своего текста повторяет подпись - только когда та обрезана: целиком она и
  // так на виду. В полосе grow молчит и подсказка со своим текстом, пока имя целиком.
  const isQuiet =
    hint === undefined ? !pinned && !(isGrow ? isMiddleCut : isEllipsed) : isGrow && !isMiddleCut
  const place = {
    '--tab-indent': indent,
    ...(offset && { transform: `translate(${offset.x}px, ${offset.y}px)` }),
  } as CSSProperties

  const handleAuxClick = (event: MouseEvent) => {
    if (isClosable && event.button === MIDDLE_MOUSE_BUTTON) onClose()
  }

  return (
    <div
      ref={ref}
      className={clsx(
        styles.closableTab,
        pinned ? styles.pinned : styles[width],
        active && styles.active,
        tinted && styles.tinted,
        groupEnd && styles.groupEnd,
        lifted && styles.lifted,
        !isClosable && styles.fixed,
        call && [styles.calling, styles[call]],
      )}
      // eslint-disable-next-line no-restricted-syntax -- глубина форка и сдвиг под рукой меняются на лету
      style={place}
      onMouseDown={onMouseDown}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}>
      {call !== undefined && <CallLight call={call} since={callSince} calm={calm} />}
      {editor ? (
        <span className={styles.label}>
          {leading}
          {editor}
        </span>
      ) : (
        <Tooltip label={hint ?? label} stretch disabled={isQuiet}>
          <button
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={pinned ? label : undefined}
            className={styles.label}
            onClick={onActivate}
            onAuxClick={handleAuxClick}>
            {leading && <span className={styles.leading}>{leading}</span>}
            {pinned ? null : isGrow ? (
              <span ref={boxRef} className={styles.cut}>
                <span ref={wholeRef} className={styles.cutWhole} data-case={letterCase(label)}>
                  {label}
                </span>
                <span className={styles.cutShown} data-case={letterCase(label)} aria-hidden>
                  {shown}
                </span>
              </span>
            ) : (
              <span ref={textRef} className={styles.text} data-case={letterCase(label)}>
                {label}
              </span>
            )}
            {trailing && <span className={styles.trailing}>{trailing}</span>}
          </button>
        </Tooltip>
      )}
      {isClosable && (
        <span className={styles.close}>
          <IconButton icon={X} size="sm" label={closeLabel} onClick={onClose} />
        </span>
      )}
    </div>
  )
}
