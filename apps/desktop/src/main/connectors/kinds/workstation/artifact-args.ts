import { basename } from 'node:path'

import { artifactIdOf } from '@shared/artifact-link'
import { isProviderId } from '@shared/providers'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeCall } from '../native-tools'
import type { CommentAi } from '../../../artifacts/artifact-threads'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { callAuthor } from './call-author'
import { isOutside, projectOf } from './workstation-args'

/** Аргументы, общие у страниц и холстов: какой артефакт, чей разговор и на чью полку. */
export const ID_ARG = {
  type: 'string',
  description: 'The link aw://artifact/<id> or the id from artifact_list.',
}

export const idArg = (args: Record<string, unknown>, ports: WorkstationPorts): string => {
  const id = artifactIdOf(stringArg(args, 'id', true))
  if (!ports.artifacts().has(id)) {
    throw new ArgumentError(`No artifact ${id}. artifact_list shows what there is.`)
  }
  if (ports.artifacts().isTrashed(id)) {
    throw new ArgumentError(
      `The user moved artifact ${id} to the trash. Only the user can restore it, in Artifacts > Trash. Do not make a copy unless they ask.`,
    )
  }

  return id
}

/** Чей разговор зовёт инструмент; ai - вызов снаружи IDE. */
export const providerOf = async (ports: WorkstationPorts, call: NativeCall): Promise<CommentAi> => {
  const author = await callAuthor(ports, call)

  return author.kind === 'ai' && isProviderId(author.provider) ? author.provider : 'ai'
}

export const projectFor = (
  args: Record<string, unknown>,
  call: NativeCall,
  ports: WorkstationPorts,
) => {
  // Снаружи IDE проекта может не быть: страница тогда в Home, ничьих не бывает (ADR 0282).
  const home = ports.projects.state().projects.find((project) => project.home)
  const isNowhere = isOutside(call) && args['project'] === undefined
  const path = isNowhere && home ? home.rootPath : projectOf(args, call, ports.projects)

  return { name: basename(path), path }
}
