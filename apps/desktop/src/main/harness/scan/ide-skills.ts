import type { ProviderId } from '@shared/providers'

import { ideSkillsDir } from '../../skills/ide-skill'
import type { FoundItem, ScanContext } from './found-item'
import { skillItems } from './skill-items'

/**
 * Скиллы IDE в проекте «только проектный харнес» (ADR 0319): туда они приходят из данных IDE, а не
 * из личной папки, и потому остаются. В обычном проекте их видно там, где они лежат, - у человека.
 */
export const ideSkillItems = (provider: ProviderId, context: ScanContext): Promise<FoundItem[]> =>
  context.only
    ? skillItems({
        provider,
        level: 'ide',
        dir: ideSkillsDir(context.dataDir),
        group: 'Agentic Workstation',
        commandOf: (name) => `/${name}`,
        modelInvokes: () => true,
      })
    : Promise.resolve([])
