import clsx from 'clsx'

import { HelpButton } from '../HelpButton/HelpButton'
import { IconPlaque } from '../IconPlaque/IconPlaque'
import { HELP_SIZE } from './PageHeader.constants'
import styles from './PageHeader.module.scss'
import type { PageHeaderProps } from './PageHeader.types'

/**
 * Шапка вида в середине окна (Connectors, сценарии, статистика): полоса над прокруткой со
 * своей подложкой и линией снизу - иконка вида, заголовок, справа действия и «?» с
 * пояснением у самого края, ростом с ряд, как кнопки рядом (ADR 0227). Пояснения абзацем нет:
 * текст в интерфейсе не копится. Вкладки или фильтры вида - нижний ряд под линией (toolbar), а
 * не своя полоса в фиче. Не уезжает с прокруткой. Разделы под ней - Section. sm - шапка вида
 * боковой панели: заголовок мельче, без плитки иконки.
 */
export const PageHeader = ({
  icon,
  iconTone,
  title,
  help,
  actions,
  toolbar,
  size = 'md',
}: PageHeaderProps) => (
  <header className={clsx(styles.pageHeader, styles[size])}>
    <div className={styles.strip}>
      {icon && size === 'md' && <IconPlaque icon={icon} tone={iconTone} />}
      <h1 className={styles.title}>{title}</h1>
      {(actions || help) && (
        <div className={styles.actions}>
          {actions}
          {help && <HelpButton {...help} size={HELP_SIZE[size]} />}
        </div>
      )}
    </div>
    {toolbar && <div className={styles.toolbar}>{toolbar}</div>}
  </header>
)
