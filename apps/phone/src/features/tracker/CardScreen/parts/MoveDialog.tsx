import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { TrackerBoardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'

import { OptionList } from '../../../../shell/OptionList/OptionList'

/**
 * Колонки листа, где лежит карточка, - строками; у недельного - дни «неделя · день». Перенос - в
 * конец колонки: порядок внутри неё правят за столом.
 */
export const groupsAround = (board: TrackerBoardWire | undefined, groupId: string) => {
  const project = board?.projects.find((one) =>
    one.flows.some((flow) => flow.groups.some((group) => group.id === groupId)),
  )

  return (project?.flows ?? []).flatMap((flow) =>
    flow.groups.map((group) => ({ id: group.id, flow: flow.title, title: group.title })),
  )
}

export const MoveDialog = ({
  open,
  board,
  groupId,
  busy,
  onMove,
  onClose,
}: {
  open: boolean
  board: TrackerBoardWire | undefined
  groupId: string
  busy: boolean
  onMove: (groupId: string) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const [picked, setPicked] = useState(groupId)
  const groups = groupsAround(board, groupId)

  const handleMove = () => {
    if (picked !== groupId) onMove(picked)

    onClose()
  }

  return (
    <Dialog
      open={open}
      title={t('cardEdit.move.title')}
      onSubmit={handleMove}
      onClose={onClose}
      actions={
        <>
          <Button size="touch" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            size="touch"
            variant="primary"
            type="submit"
            disabled={busy || picked === groupId}>
            {t('cardEdit.move.submit')}
          </Button>
        </>
      }>
      <OptionList
        label={t('cardEdit.move.title')}
        options={groups.map((group) => ({
          value: group.id,
          label: group.flow
            ? t('cardEdit.move.groupIn', { flow: group.flow, group: group.title })
            : group.title,
        }))}
        isSelected={(value) => value === picked}
        onSelect={setPicked}
      />
    </Dialog>
  )
}
