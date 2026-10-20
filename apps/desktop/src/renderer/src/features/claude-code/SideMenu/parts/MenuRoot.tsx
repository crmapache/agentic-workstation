import {
  Plug,
  Puzzle,
  History,
  Settings,
  Smartphone,
  UsersRound,
  ChartNoAxesColumn,
  MessageSquareText,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Menu } from '@amazing-ide/ui/Menu'
import { MenuItem } from '@amazing-ide/ui/MenuItem'

import { useMenuSummary } from '../SideMenu.hooks'
import { useClaudeCodeStore } from '../../claude-code.store'
import type { MenuScreenProps } from '../../claude.types'
import { useStatisticsRow } from '../../stats-menu.hooks'
import { AuthorCard } from '../../AuthorCard/AuthorCard'
import { HolidayDevItem } from '../../HolidayDevItem/HolidayDevItem'

/**
 * Корень бокового меню: пункт - экран, справа - что он скажет, не открывая его (число
 * разговоров, «4/5» серверов, имя аккаунта цветом его состояния).
 */
export const MenuRoot = (props: MenuScreenProps) => {
  const { t } = useTranslation()
  const pickMenu = useClaudeCodeStore((store) => store.pickMenu)
  const summary = useMenuSummary(props)
  const statistics = useStatisticsRow(props.project.id)

  return (
    <>
      <Menu label={t('claudeCode.menu.titles.menu.title')} autoFocus>
        <MenuItem
          icon={History}
          iconTone="neutral"
          label={t('claudeCode.menu.rows.history.label')}
          description={t('claudeCode.menu.rows.history.sub')}
          hint={summary.history?.text}
          chevron
          onSelect={() => pickMenu('history')}
        />
        <MenuItem
          icon={Plug}
          iconTone={summary.mcp?.tone ?? 'neutral'}
          label={t('claudeCode.menu.rows.mcp.label')}
          description={t('claudeCode.menu.rows.mcp.sub')}
          hint={summary.mcp?.text}
          hintTone={summary.mcp?.tone}
          chevron
          onSelect={() => pickMenu('mcp')}
        />
        <MenuItem
          icon={Puzzle}
          iconTone="neutral"
          label={t('claudeCode.menu.rows.plugins.label')}
          description={t('claudeCode.menu.rows.plugins.sub')}
          hint={summary.plugins?.text}
          chevron
          onSelect={() => pickMenu('plugins')}
        />
        <MenuItem
          icon={UsersRound}
          iconTone={summary.accounts?.tone ?? 'neutral'}
          label={t('claudeCode.menu.rows.accounts.label')}
          description={t('claudeCode.menu.rows.accounts.sub')}
          hint={summary.accounts?.text}
          hintTone={summary.accounts?.tone}
          chevron
          onSelect={() => pickMenu('accounts')}
        />
        {/* Как в ACC - после аккаунтов: слово состояния связи, плитка - его цветом. */}
        <MenuItem
          icon={Smartphone}
          iconTone={summary.remote.tone}
          label={t('claudeCode.menu.rows.remote.label')}
          description={t('claudeCode.menu.rows.remote.sub')}
          hint={summary.remote.text}
          hintTone={summary.remote.tone}
          chevron
          onSelect={() => pickMenu('remote')}
        />
        {/* Не экран меню, а вкладка в полосе (график за месяц хочет всю панель): меню
            закрывается, справа - ачивки, где взята хоть одна планка, из всех. */}
        <MenuItem
          icon={ChartNoAxesColumn}
          iconTone="neutral"
          label={t('claudeCode.menu.rows.statistics.label')}
          description={t('claudeCode.menu.rows.statistics.sub')}
          hint={statistics.hint ?? undefined}
          chevron
          onSelect={statistics.open}
        />
        {/* Две свои строки панели - последними: настройки настраивают её, отзыв - о ней,
            и ни одной не место среди строк выше. */}
        <MenuItem
          icon={Settings}
          iconTone="neutral"
          label={t('claudeCode.menu.rows.settings.label')}
          description={t('claudeCode.menu.rows.settings.sub')}
          chevron
          onSelect={() => pickMenu('settings')}
        />
        <MenuItem
          icon={MessageSquareText}
          iconTone="neutral"
          label={t('claudeCode.menu.rows.feedback.label')}
          description={t('claudeCode.menu.rows.feedback.sub')}
          chevron
          onSelect={() => pickMenu('feedback')}
        />
        {/* Только в dev: праздничный слой в обычный день (в сборке строки нет). */}
        {import.meta.env.DEV && <HolidayDevItem />}
      </Menu>
      <AuthorCard />
    </>
  )
}
