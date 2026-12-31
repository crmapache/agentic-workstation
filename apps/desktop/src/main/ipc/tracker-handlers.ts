import type { BrowserWindow } from 'electron'

import { COMMENT_LIMITS } from '@shared/tracker-comments'
import type { PlacedSpot } from '@shared/tracker-spot'
import type { TrackerStaged, TrackerInvokeContract } from '@shared/ipc/tracker.contract'

import type { StagedPaths } from '../tracker/tracker-file-desk'
import type { TrackerRuntime } from '../tracker/tracker-setup'
import type { TrackerPlace } from '../tracker/tracker-spaces'
import type { WorkspaceService } from '../workspace/workspace-service'
import { broadcast } from './broadcast'
import type { InvokeHandlers } from './handle'
import { parseTrackerOp, parseSendRequest } from './tracker-validate'
import { assertString } from './validate'

type TrackerChannels = keyof TrackerInvokeContract

/** Потолки того, что окно присылает комментарию: пути и имена - не файлы. */
const MAX_PATHS = COMMENT_LIMITS.files
const MAX_PATH_CHARS = 4_096
const MAX_NAME_CHARS = 500
/** base64 вставленного файла: 50 МБ байтов - это 4/3 от них символами. */
const MAX_PASTED_CHARS = 70_000_000

/** Открытый проект окна как место доски: путь, имя и отметка дома. */
export const trackerPlaceOf = (workspace: WorkspaceService, projectId: unknown): TrackerPlace => {
  assertString(projectId, 'projectId')

  const project = workspace.findProject(projectId)

  if (!project) throw new Error(`Проект ${projectId} не открыт`)

  return { rootPath: project.rootPath, name: project.name, home: project.home === true }
}

const paths = (value: unknown): string[] => {
  if (!Array.isArray(value) || value.length > MAX_PATHS)
    throw new Error('Недопустимый список путей')

  return value.map((path) => {
    assertString(path, 'path')

    if (path.length > MAX_PATH_CHARS || path.includes('\0')) throw new Error('Недопустимый путь')

    return path
  })
}

/** id файлов из окна: список строк не длиннее потолка комментария. */
const ids = (value: unknown): string[] => {
  if (!Array.isArray(value) || value.length > MAX_PATHS) throw new Error('Недопустимый список id')

  return value.map((id) => {
    assertString(id, 'id')

    return id
  })
}

const staged = (result: StagedPaths): TrackerStaged => ({
  files: result.files,
  refused: result.refused.length,
})

/** Каналы трекера (ADR 0101, 0236): проверить запрос и позвать сервис. */
export const createTrackerHandlers = (
  workspace: WorkspaceService,
  { tracker, runs, sorts, files }: TrackerRuntime,
  getWindow: () => BrowserWindow | null,
): Pick<InvokeHandlers, TrackerChannels> => {
  const place = (projectId: unknown) => trackerPlaceOf(workspace, projectId)
  const id = (value: unknown, name: string): string => {
    assertString(value, name)

    return value
  }
  /** Проект чата - первым: у клонов одного репозитория доска общая. */
  const spotFor = async (projectId: unknown, spotId: unknown): Promise<PlacedSpot | null> => {
    const own = place(projectId).rootPath
    const found = tracker.spot(id(spotId, 'id'))

    if (!found) return null

    const paths = [...found.paths].sort((a, b) => Number(b === own) - Number(a === own))

    return { ...found.spot, projectPath: await workspace.firstExisting(paths) }
  }

  return {
    'tracker:board': ({ projectId }) => tracker.board(place(projectId)),
    'tracker:cardNumbers': ({ projectId }) => tracker.cardNumbers(place(projectId)),
    'tracker:spot': ({ projectId, id: spotId }) => spotFor(projectId, spotId),
    'tracker:pointOut': async ({ projectId, id: spotId }) => {
      const spot = await spotFor(projectId, spotId)

      if (!spot?.projectPath) return

      await workspace.openProject(spot.projectPath)
      broadcast('tracker:pointed', {
        projectPath: spot.projectPath,
        listId: spot.listId,
        id: spot.id,
      })
    },
    'tracker:apply': ({ projectId, op }) => tracker.apply(place(projectId), parseTrackerOp(op)),
    'tracker:send': (request) => runs.send(place(request.projectId), parseSendRequest(request)),
    'tracker:sort': ({ projectId, groupId }) =>
      sorts.start(place(projectId), id(groupId, 'groupId')),
    'tracker:sortings': () => sorts.view(),
    'tracker:retrySort': ({ sortingId }) => sorts.retry(id(sortingId, 'sortingId')),
    'tracker:dropSort': ({ sortingId }) => sorts.drop(id(sortingId, 'sortingId')),
    'tracker:comments': ({ projectId, cardId }) =>
      tracker.comments(place(projectId), id(cardId, 'cardId')),
    'tracker:search': ({ projectId, query }) => {
      assertString(query, 'query')

      return tracker.search(place(projectId), query)
    },
    'tracker:pickFiles': async ({ max }) =>
      staged(await files.pick(getWindow(), typeof max === 'number' ? max : COMMENT_LIMITS.files)),
    'tracker:discardStaged': (request) => files.discard(ids(request.ids)),
    'tracker:stagePaths': async (request) => staged(await files.stagePaths(paths(request.paths))),
    'tracker:stagePasted': ({ name, data }) => {
      assertString(name, 'name')
      assertString(data, 'data')

      if (name.length > MAX_NAME_CHARS || data.length > MAX_PASTED_CHARS)
        throw new Error('Недопустимый файл')

      return files.stagePasted(name, Buffer.from(data, 'base64'))
    },
    'tracker:filePreview': ({ projectId, fileId, whole }) =>
      files.preview(place(projectId), id(fileId, 'fileId'), whole === true),
    'tracker:openFile': ({ projectId, fileId, reveal }) =>
      files.open(place(projectId), id(fileId, 'fileId'), reveal === true),
  }
}
