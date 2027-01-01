import { Layers, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'
import { TextField } from '@agentic-workstation/ui/TextField'

import { useHarness, useHarnessWatch } from '../harness.queries'
import { useHarnessStore } from '../harness.store'
import { sectionsOf, visibleItems } from '../harness.utils'
import { ItemModal } from '../ItemModal/ItemModal'
import { ProjectOnlyCard } from '../ProjectOnlyCard/ProjectOnlyCard'
import { useLayoutStore } from '../../../state/layout.store'
import { useActiveProject } from '../../../state/workspace.queries'
import styles from './HarnessView.module.scss'
import { HarnessSections } from './parts/HarnessSections'
import { LanguagePicker } from './parts/LanguagePicker'
import { ProviderPicker } from './parts/ProviderPicker'
import { SyncControl } from './parts/SyncControl'
import { SyncNotice } from './parts/SyncNotice'
import { ViewFilters } from './parts/ViewFilters'

/**
 * Вид Harness в середине окна (ADR 0185): что у провайдеров ИИ есть в открытом проекте -
 * уровнями от общего к частному, карточками от служебного ИИ. Пока вид открыт, главный процесс
 * следит за папками харнесса; кнопка Sync описывает только новое и изменённое.
 */
export const HarnessView = () => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const projectPath = project?.rootPath ?? null
  const shown = useLayoutStore(
    (store) => store.main.isOpen && store.main.activeViewId === 'harness',
  )
  const { data } = useHarness(projectPath, shown)
  const provider = useHarnessStore((store) => store.provider)
  const query = useHarnessStore((store) => store.query)
  const kinds = useHarnessStore((store) => store.kinds)
  const grouping = useHarnessStore((store) => store.grouping)
  const setQuery = useHarnessStore((store) => store.setQuery)

  useHarnessWatch(projectPath, shown)

  const items = data ? visibleItems(data.items, provider, query, kinds) : []
  const sections = sectionsOf(items, grouping, t)

  return (
    <div className={styles.view}>
      <PageHeader
        icon={Layers}
        title={t('harness.title')}
        help={{
          label: t('harness.help.label'),
          title: t('harness.help.title'),
          text: t('harness.help.text'),
          closeLabel: t('common.close'),
        }}
        actions={
          data && (
            <div className={styles.actions}>
              <LanguagePicker state={data} />
              <SyncControl state={data} />
            </div>
          )
        }
        toolbar={
          data && (
            <>
              <ProviderPicker items={data.items} />
              <ViewFilters />
            </>
          )
        }
      />
      <div className={styles.scroller}>
        <div className={styles.page}>
          {data && <ProjectOnlyCard state={data} />}
          <TextField
            label={t('harness.search')}
            hideLabel
            icon={Search}
            placeholder={t('harness.search')}
            value={query}
            onChange={setQuery}
          />
          {data && <SyncNotice state={data} />}
          {data && sections.length === 0 ? (
            <EmptyState
              icon={Layers}
              title={t(query ? 'harness.empty.search' : 'harness.empty.title')}
            />
          ) : (
            <HarnessSections sections={sections} />
          )}
        </div>
      </div>
      {data && <ItemModal items={data.items} project={project} />}
    </div>
  )
}
