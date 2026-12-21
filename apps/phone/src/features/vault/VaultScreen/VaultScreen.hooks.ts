import { useState } from 'react'

import { vaultSections } from '../vault.utils'
import type { RouteOf } from '../../../lib/route.types'
import { useVault } from '../../../state/desk-data.queries'
import { useDesk } from '../../../state/desk.queries'
import { useInventory } from '../../../state/remote.queries'

/** Записи проекта и общие, ждущие человека - первыми, с поиском по имени и сайту. */
export const useVaultScreen = (route: RouteOf<'vault'>) => {
  const { agentId, projectKey } = route
  const project = useInventory(agentId).data?.projects.find((one) => one.key === projectKey)
  const desk = useDesk(agentId)
  const vault = useVault(agentId, projectKey)
  const [query, setQuery] = useState('')
  const sections = vault.data ? vaultSections(vault.data, query) : null

  return { project, desk, vault, query, setQuery, sections }
}
