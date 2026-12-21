import { useState } from 'react'

import type { CommitPushWire } from '@agentic-workstation/remote-protocol/git-wire-types'

import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import { useChanges } from '../../../state/desk-data.queries'
import { queryKeys } from '../../../state/query-keys'
import { useInventory } from '../../../state/remote.queries'

/**
 * Изменения проекта и кнопка Commit and push: та же, что в шапке окна, - всё одним коммитом,
 * сообщение пишет ИИ. Итог стоит на экране, пока его не сменил следующий; список после коммита
 * перечитывается.
 */
export const useChangesScreen = (route: RouteOf<'changes'>) => {
  const { agentId, projectKey } = route
  const project = useInventory(agentId).data?.projects.find((one) => one.key === projectKey)
  const changes = useChanges(agentId, projectKey)
  const navigate = useRouter((state) => state.navigate)
  const commit = useCommand(agentId, 'git.commitPush', {
    invalidates: queryKeys.changes(agentId, projectKey),
  })
  const [asking, setAsking] = useState(false)
  const [result, setResult] = useState<CommitPushWire | null>(null)

  const handleCommit = () => {
    setResult(null)
    commit.mutate({ projectKey }, { onSuccess: (data) => setResult(data) })
  }

  const handleOpen = (path: string) => navigate({ name: 'diff', agentId, projectKey, path })

  const listed = changes.data?.state === 'listed' ? changes.data : null

  return {
    project,
    changes,
    listed,
    committing: commit.isPending,
    canCommit: !!listed && listed.files.length > 0 && !commit.isPending,
    asking,
    setAsking,
    result,
    handleCommit,
    handleOpen,
  }
}
