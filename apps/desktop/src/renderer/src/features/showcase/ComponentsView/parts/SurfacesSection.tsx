import { useState } from 'react'
import {
  Pin,
  Mail,
  Plus,
  FilePlus,
  Sparkles,
  FileCheck2,
  FolderOpen,
  MoreHorizontal,
  SquareTerminal,
  MousePointerClick,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Avatar } from '@agentic-workstation/ui/Avatar'
import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Kbd } from '@agentic-workstation/ui/Kbd'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSection } from '@agentic-workstation/ui/MenuSection'
import { MenuSeparator } from '@agentic-workstation/ui/MenuSeparator'
import { Tile } from '@agentic-workstation/ui/Tile'

import { KBD_SAMPLES, OWNER_AVATAR } from '../ComponentsView.constants'
import styles from '../ComponentsView.module.scss'
import { ShowcaseSection } from '../../ShowcaseSection/ShowcaseSection'
import { Specimen } from '../../Specimen/Specimen'
import { FoldSectionsSpecimen } from './FoldSectionsSpecimen'
import { PageSpecimen } from './PageSpecimen'
import { PageToolbarSpecimen } from './PageToolbarSpecimen'
import { PanelHeaderSpecimen } from './PanelHeaderSpecimen'

/**
 * Раздел «Поверхности»: вид с шапкой и разделами, шапка с нижним рядом вкладок, разделы со
 * свёрткой, карточка (и свёрнутая до шапки), плитки сеткой, пустое состояние и меню вне
 * всплывающей панели.
 */
export const SurfacesSection = () => {
  const { t } = useTranslation('showcase')
  const [isCardExpanded, setIsCardExpanded] = useState(false)

  return (
    <ShowcaseSection title={t('sections.surfaces')}>
      <PageSpecimen />
      <PageToolbarSpecimen />
      <FoldSectionsSpecimen />
      <PanelHeaderSpecimen />

      <Specimen label={t('specimens.card')} layout="column">
        <Card
          title={t('samples.cardTitle')}
          description={t('samples.cardDescription')}
          actions={<IconButton icon={MoreHorizontal} size="sm" label={t('samples.more')} />}>
          {t('samples.cardBody')}
          <div className={styles.cardBadges}>
            <Badge tone="success">{t('samples.active')}</Badge>
            <Badge tone="accent">{t('samples.ahead')}</Badge>
            <Kbd keys={KBD_SAMPLES[0] ?? []} />
          </div>
        </Card>
        <Card size="sm" title={t('samples.cardCompactTitle')} count={3}>
          {t('samples.cardCompactBody')}
        </Card>
        {/* Нажимается вся (onPress): под курсором светлеет, кнопки внутри - сами по себе. */}
        <Card size="sm" title={t('samples.cardPressTitle')} onPress={() => undefined}>
          {t('samples.cardPressBody')}
        </Card>
        {/* Плитка ленты и дока панели: слово в строке подписи (hint), подвал за линией (footer). */}
        <Card
          size="sm"
          tone="accent"
          title={t('samples.cardDockTitle')}
          hint={t('samples.cardDockHint')}
          footer={
            <>
              <Button variant="primary" size="sm">
                {t('samples.cardDockApprove')}
              </Button>
              <span className={styles.cardFooterSpacer} />
              <span className={styles.cardFooterMeta}>{t('samples.cardDockTime')}</span>
            </>
          }>
          {t('samples.cardDockBody')}
        </Card>
        {/* Чья (проект уведомления, ADR 0238): значок на месте иконки, имя - первым в строке. */}
        <Card
          owner={{ avatar: OWNER_AVATAR, name: t('samples.ownerName') }}
          title={t('samples.cardCollapseTitle')}
          description={t('samples.cardOwnerDescription')}>
          {t('samples.toastOwnerText')}
        </Card>
        {/* Сворачивается до шапки (collapse): стрелка и щелчок по шапке. */}
        <Card
          icon={FileCheck2}
          title={t('samples.cardCollapseTitle')}
          description={t('samples.cardCollapseDescription')}
          collapse={{
            expanded: isCardExpanded,
            label: isCardExpanded ? t('samples.cardCollapse') : t('samples.cardExpand'),
            onToggle: () => setIsCardExpanded((value) => !value),
          }}>
          {t('samples.cardCollapseBody')}
        </Card>
      </Specimen>

      <Specimen label={t('specimens.tile')} layout="column">
        <div className={styles.tileGrid}>
          <Tile
            icon={Mail}
            iconTone="danger"
            title={t('samples.tileTitle')}
            description={t('samples.tileDescription')}
            meta={t('samples.tileMeta')}
            status={<Badge tone="success">{t('samples.active')}</Badge>}
            onClick={() => undefined}
          />
          <Tile
            icon={SquareTerminal}
            title={t('samples.tileMutedTitle')}
            description={t('samples.tileMutedDescription')}
            meta={t('samples.tileMeta')}
            status={<Badge tone="neutral">{t('samples.tileOff')}</Badge>}
            muted
            onClick={() => undefined}
          />
          <Tile
            icon={Sparkles}
            iconTone="accent"
            title={t('samples.tileWrapTitle')}
            description={t('samples.tileWrapDescription')}
            wrapTitle
            wrapDescription
            meta={t('samples.tileWrapMeta')}
            onClick={() => undefined}
          />
          <Tile
            icon={Plus}
            iconTone="accent"
            variant="dashed"
            title={t('samples.tileAddTitle')}
            description={t('samples.tileAddDescription')}
            wrapDescription
            onClick={() => undefined}
          />
        </div>
      </Specimen>

      <Specimen label={t('specimens.emptyState')} layout="column">
        <div className={styles.emptyBox}>
          <EmptyState
            icon={MousePointerClick}
            title={t('samples.emptyTitle')}
            description={t('samples.emptyText')}
          />
        </div>
      </Specimen>

      <Specimen label={t('specimens.menu')} layout="column">
        <div className={styles.menuBox}>
          <Menu label={t('samples.menuLabel')}>
            <MenuItem icon={FilePlus} label={t('samples.newFile')} onSelect={() => undefined} />
            <MenuItem
              icon={FolderOpen}
              label={t('samples.openFile')}
              hint={t('samples.notBuilt')}
              disabled
              onSelect={() => undefined}
            />
            <MenuItem
              icon={Pin}
              label={t('samples.pinItem')}
              description={t('samples.pinCrowded')}
              wrapDescription
              disabled
              onSelect={() => undefined}
            />
            <MenuSeparator />
            <MenuSection title={t('samples.menuSection')}>
              <MenuItem
                leading={<Avatar initials="AW" tone={0} />}
                label={t('samples.currentItem')}
                description={t('samples.currentPath')}
                current
                onSelect={() => undefined}
              />
              <MenuItem
                leading={<Avatar initials="RR" tone={1} />}
                label={t('samples.otherItem')}
                description={t('samples.otherPath')}
                onSelect={() => undefined}
              />
            </MenuSection>
            <MenuSection title={t('samples.menuSectionFolded')} collapsible defaultCollapsed>
              <MenuItem
                leading={<Avatar initials="LL" tone={2} />}
                label={t('samples.olderItem')}
                description={t('samples.olderPath')}
                onSelect={() => undefined}
              />
            </MenuSection>
          </Menu>
        </div>
      </Specimen>
    </ShowcaseSection>
  )
}
