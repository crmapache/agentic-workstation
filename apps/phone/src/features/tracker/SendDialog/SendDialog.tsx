import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { CommandArgs } from '@agentic-workstation/remote-protocol/commands'
import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'

import { navigateFromHere } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import { useWatch, useQueues } from '../../../state/remote.queries'
import { useToastStore } from '../../../state/toast.store'
import { OptionList } from '../../../shell/OptionList/OptionList'

type Source = CommandArgs<'tracker.send'>['source']

const NEW_WORKTREE = 'new-worktree'

const NEW_FOLDER = 'new-folder'

/**
 * Карточку или колонку - в очередь сценариев (ADR 0259), как кнопка доски окна: новая очередь в
 * своей worktree (работа не трогает файлы проекта) или в папке проекта, либо в конец открытой
 * очереди проекта. Ушло - экран очереди: там видно, что пошло. Стоит, только пока открыт: очереди
 * проекта он смотрит подпиской, и закрытый держал бы её зря.
 */
export const SendDialog = ({
  agentId,
  projectKey,
  source,
  onClose,
}: {
  agentId: string
  projectKey: string
  source: Source
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const [target, setTarget] = useState(NEW_WORKTREE)
  const send = useCommand(agentId, 'tracker.send')
  const show = useToastStore((state) => state.show)
  const queues = useQueues(agentId, projectKey).data?.queues ?? []
  const open = queues.filter((queue) => queue.closedAt === 0)

  useWatch(agentId, { kind: 'queues', scope: projectKey })

  const handleSend = async () => {
    const navigate = navigateFromHere()
    const data = await send
      .mutateAsync({
        projectKey,
        source,
        target:
          target === NEW_WORKTREE || target === NEW_FOLDER
            ? { kind: 'new', worktree: target === NEW_WORKTREE }
            : { kind: 'queue', queueId: target },
      })
      .catch(() => null)

    onClose()

    if (!data) return

    show(t('cardEdit.send.sent', { count: data.sent }), undefined, 'neutral')
    navigate({ name: 'queue', agentId, projectKey, queueId: data.queueId })
  }

  return (
    <Dialog
      open
      title={t('cardEdit.send.title')}
      onSubmit={() => void handleSend()}
      onClose={onClose}
      actions={
        <>
          <Button size="touch" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="touch" variant="primary" type="submit" disabled={send.isPending}>
            {t('cardEdit.send.submit')}
          </Button>
        </>
      }>
      <OptionList
        label={t('cardEdit.send.title')}
        options={[
          {
            value: NEW_WORKTREE,
            label: t('cardEdit.send.newWorktree'),
            description: t('cardEdit.send.newWorktreeHint'),
          },
          { value: NEW_FOLDER, label: t('cardEdit.send.newFolder') },
          ...open.map((queue) => ({
            value: queue.id,
            label: queue.name,
            description:
              queue.workdir.kind === 'worktree'
                ? queue.workdir.gitBranch
                : t('queue.projectFolder'),
          })),
        ]}
        isSelected={(value) => value === target}
        onSelect={setTarget}
      />
    </Dialog>
  )
}
