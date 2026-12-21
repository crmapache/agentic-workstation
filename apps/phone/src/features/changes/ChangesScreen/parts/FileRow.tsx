import { useTranslation } from 'react-i18next'

import type { GitFileWire } from '@agentic-workstation/remote-protocol/git-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'

import { splitPath, KIND_TONES } from '../../changes.utils'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/** Изменённый файл строкой: имя, папка (у переименованного - откуда) и вид изменения меткой. */
export const FileRow = ({
  file,
  onOpen,
}: {
  file: GitFileWire
  onOpen: (path: string) => void
}) => {
  const { t } = useTranslation()
  const { name, folder } = splitPath(file.path)
  const said = file.origin ? t('changes.from', { path: file.origin }) : folder

  return (
    <ListRow
      title={name}
      description={said || undefined}
      trailing={
        <Badge variant="marker" tone={KIND_TONES[file.kind] ?? 'neutral'}>
          {t(`changes.kinds.${file.kind}`, { defaultValue: file.kind })}
        </Badge>
      }
      onClick={() => onOpen(file.path)}
    />
  )
}
