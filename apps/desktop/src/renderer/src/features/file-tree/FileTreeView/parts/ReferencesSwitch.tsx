import { useTranslation } from 'react-i18next'

import { Switch } from '@agentic-workstation/ui/Switch'

import { REFERENCES_DELAY_MS } from '../FileTreeView.constants'
import type { ReferencesSwitchProps } from '../FileTreeView.types'
import { useFileReferences } from '../../file-tree.queries'
import { useDebouncedValue } from '../../../../lib/debounce.hooks'

/**
 * «Update references», как в WebStorm: сколько импортов и ссылок на переносимое в скольких
 * файлах. Ссылок нет - переключатель погашен: переписывать нечего. Ищет главный процесс по
 * текущему диску; перенос переищет их ещё раз сам.
 */
export const ReferencesSwitch = ({
  projectId,
  moves,
  checked,
  onChange,
}: ReferencesSwitchProps) => {
  const { t } = useTranslation()
  // Ждём, когда остановится набор нового имени: сравниваем строкой, массив каждый раз новый.
  const key = moves ? JSON.stringify(moves) : null
  const settledKey = useDebouncedValue(key, REFERENCES_DELAY_MS)
  const { data, isFetching } = useFileReferences(projectId, settledKey === key ? moves : null)
  const searching = key !== settledKey || isFetching
  const found = data && data.total > 0
  const description = searching
    ? t('fileTree.references.searching')
    : found
      ? [
          t('fileTree.references.found', { count: data.total, files: data.files.length }),
          data.truncated ? t('fileTree.references.truncated') : '',
        ]
          .filter(Boolean)
          .join(' ')
      : t('fileTree.references.none')

  return (
    <Switch
      label={t('fileTree.references.label')}
      description={description}
      checked={checked && Boolean(found)}
      disabled={searching || !found}
      onChange={onChange}
    />
  )
}
