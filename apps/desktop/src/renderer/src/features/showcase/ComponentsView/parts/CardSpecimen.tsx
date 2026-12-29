import { useState } from 'react'
import { ListTodo, FileCheck2, MoreHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Kbd } from '@agentic-workstation/ui/Kbd'

import { KBD_SAMPLES, OWNER_AVATAR } from '../ComponentsView.constants'
import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Образец карточки во всех видах: обычная, плотная, нажимаемая, плитка дока с подвалом, чья
 * (значок проекта), свёрнутая до шапки и плотная со свёрткой, как задачи над полем ввода.
 */
export const CardSpecimen = () => {
  const { t } = useTranslation('showcase')
  const [isCardExpanded, setIsCardExpanded] = useState(false)
  const [isFoldExpanded, setIsFoldExpanded] = useState(true)

  return (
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
      {/* Сворачивается до шапки (collapse): стрелка и щелчок по шапке; меню (menu) - у самого края. */}
      <Card
        icon={FileCheck2}
        title={t('samples.cardCollapseTitle')}
        description={t('samples.cardCollapseDescription')}
        collapse={{
          expanded: isCardExpanded,
          label: isCardExpanded ? t('samples.cardCollapse') : t('samples.cardExpand'),
          onToggle: () => setIsCardExpanded((value) => !value),
        }}
        menu={<IconButton icon={MoreHorizontal} size="sm" label={t('samples.more')} />}>
        {t('samples.cardCollapseBody')}
      </Card>
      {/* Плотная со свёрткой (задачи над полем ввода): раскрытая - шапка подкрашенной полосой. */}
      <Card
        size="sm"
        icon={ListTodo}
        title={t('samples.cardFoldTitle')}
        hint={t('samples.cardFoldHint')}
        collapse={{
          expanded: isFoldExpanded,
          label: isFoldExpanded ? t('samples.cardCollapse') : t('samples.cardExpand'),
          onToggle: () => setIsFoldExpanded((value) => !value),
        }}>
        {t('samples.cardDockBody')}
      </Card>
    </Specimen>
  )
}
