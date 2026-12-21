import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSeparator } from '@agentic-workstation/ui/MenuSeparator'
import { Popover } from '@agentic-workstation/ui/Popover'
import { useAnchoredPopover } from '@agentic-workstation/ui/Popover.hooks'

import { MENU_GROUPS, COMMAND_LOOK } from '../FileTreeView.constants'
import type { TreeMenuProps } from '../FileTreeView.types'
import { commandKeys, commandLabel } from '../FileTreeView.utils'
import { useFileClipboard } from '../../file-tree.queries'
import { shortcutLabel } from '../../../../lib/keys'

/**
 * Меню правой кнопки в дереве, как в WebStorm: создать файл и папку (у файла - рядом), у выделенного -
 * вырезать, копировать, дублировать, у всех - вставить (в папку, а у файла - рядом с ним),
 * полный путь, показать в Finder (Проводнике), отметить избранным, переименовать, в корзину и локальная история.
 * У пустого места - корень проекта: создать, вставить, путь, Finder, история всего проекта.
 * «Вставить» гаснет, когда в системном буфере нет ни файлов, ни картинки.
 * Пустые группы не рисуются, линии стоят только между непустыми.
 */
export const TreeMenu = ({ projectId, menu, isAllowed, onCommand, onClose }: TreeMenuProps) => {
  const { t } = useTranslation()
  const { id, ref, onToggle } = useAnchoredPopover(menu?.anchor ?? null, onClose)
  const { data: board } = useFileClipboard(projectId, menu !== null)
  const canPaste = !board || board.files.length > 0 || board.image
  const groups = menu
    ? MENU_GROUPS.map((group) => group.filter((command) => isAllowed(command, menu.target))).filter(
        (group) => group.length > 0,
      )
    : []

  return (
    <Popover id={id} ref={ref} onToggle={onToggle}>
      {menu && (
        <Menu label={t('fileTree.menu.label')} autoFocus>
          {groups.map((group, index) => (
            <Fragment key={group[0]}>
              {index > 0 && <MenuSeparator />}
              {group.map((command) => {
                const keys = commandKeys(command)

                return (
                  <MenuItem
                    key={command}
                    icon={COMMAND_LOOK[command].icon}
                    label={t(commandLabel(command))}
                    hint={keys && shortcutLabel(keys)}
                    disabled={command === 'paste' && !canPaste}
                    onSelect={() => onCommand(command, menu.target)}
                  />
                )
              })}
            </Fragment>
          ))}
        </Menu>
      )}
    </Popover>
  )
}
