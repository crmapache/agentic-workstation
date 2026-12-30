import { copyFile } from 'node:fs/promises'

import { dialog } from 'electron'
import type { BrowserWindow } from 'electron'

import type { ArtifactAsk } from '@shared/artifacts'
import type { ArtifactsInvokeContract } from '@shared/ipc/artifacts.contract'

import { commentAct } from '@agentic-workstation/artifact-kit/comments/act'

import type { ArtifactsRuntime } from '../artifacts/artifact-setup'
import { shotOf } from '../window/window-shot'
import type { InvokeHandlers } from './handle'
import { assertFlag, assertOneOf, assertPaths, assertString } from './validate'

type ArtifactsChannels = keyof ArtifactsInvokeContract

/** Просьба длиннее страницы - уже не просьба, а вставленный файл. */
const WISH_MAX = 20_000

const askOf = (ask: ArtifactAsk, isKnown: (path: string) => boolean): ArtifactAsk => {
  const { wish, palette, projectPath } = ask
  assertString(wish, 'wish')
  assertString(palette, 'palette')
  if (!wish.trim() || wish.length > WISH_MAX) throw new Error('Просьба пустая или слишком длинная')
  assertString(projectPath, 'projectPath')
  if (!isKnown(projectPath)) throw new Error('Такого проекта в IDE нет')

  return { wish: wish.trim(), palette, projectPath }
}

/** Каналы артефактов (ADR 0278): проверить запрос и позвать службу. */
export const createArtifactsHandlers = (
  artifacts: ArtifactsRuntime,
  isKnownProject: (path: string) => boolean,
  getWindow: () => BrowserWindow | null,
): Pick<InvokeHandlers, ArtifactsChannels> => {
  const { service, writer } = artifacts
  const idOf = ({ id }: { id: string }) => {
    assertString(id, 'id')

    return id
  }

  return {
    'artifacts:state': () => artifacts.state(),
    'artifacts:write': (ask) => void writer.start(askOf(ask, isKnownProject)),
    'artifacts:retryWriting': (request) => void writer.retry(idOf(request)),
    'artifacts:dropWriting': (request) => void writer.drop(idOf(request)),
    'artifacts:open': async (request) => void (await artifacts.open(idOf(request), false)),
    'artifacts:setPalette': (request) => {
      assertString(request.palette, 'palette')
      service.setPalette(idOf(request), request.palette)
    },
    'artifacts:duplicate': (request) =>
      service.duplicate(idOf(request), (title) => `${title} (copy)`),
    'artifacts:openInBrowser': (request) => {
      if (request.version !== null) assertString(request.version, 'version')

      return artifacts.openInBrowser(idOf(request), request.version)
    },
    'artifacts:cover': (request) => {
      assertString(request.version, 'version')

      return artifacts.cover(idOf(request), request.version)
    },
    'artifacts:shot': (area) => shotOf(getWindow(), area),
    'artifacts:trash': ({ ids }) => service.trash(assertPaths(ids, 'ids')),
    'artifacts:untrash': ({ ids }) => service.untrash(assertPaths(ids, 'ids')),
    'artifacts:erase': ({ ids }) => service.erase(assertPaths(ids, 'ids')),
    'artifacts:versions': (request) => service.versions(idOf(request)),
    'artifacts:restore': (request) => {
      assertString(request.version, 'version')

      return service.restore(idOf(request), request.version)
    },
    'artifacts:share': (request) =>
      artifacts.share(
        idOf(request),
        assertOneOf(request.access, ['private', 'public'], 'access'),
        assertFlag(request.guests, 'guests'),
      ),
    'artifacts:updateLink': (request) => service.updateLink(idOf(request)),
    'artifacts:threads': (request) => service.threads(idOf(request)),
    'artifacts:comment': async (request) => {
      const act = commentAct.safeParse(request.act)
      if (!act.success) return false

      try {
        await service.act(idOf(request), act.data)

        return true
      } catch (error) {
        console.warn('[artifacts] комментарий не лёг:', error)

        return false
      }
    },
    'artifacts:seen': (request) => service.seen(idOf(request)),
    'artifacts:saveFile': async (request) => {
      const { version, src, name } = request
      assertString(version, 'version')
      assertString(src, 'src')
      assertString(name, 'name')
      const found =
        service.hasVersion(idOf(request), version) && (await artifacts.contents.asset(version, src))
      if (!found) return false
      const window = getWindow()
      const options = { defaultPath: name }
      const { filePath } = window
        ? await dialog.showSaveDialog(window, options)
        : await dialog.showSaveDialog(options)
      if (!filePath) return false
      await copyFile(found.path, filePath)

      return true
    },
  }
}
