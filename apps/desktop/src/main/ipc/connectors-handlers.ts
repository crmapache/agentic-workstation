import { clipboard } from 'electron'

import { OUTSIDE_COPIES } from '@shared/connectors'

import {
  openChromeExtensions,
  revealExtensionFolder,
  openDiskAccessSettings,
} from '../browser/browser-open'
import { openInAgentApp, installedAgentApps } from '../connectors/agent-apps'
import { MAX_AGENT_PROMPT } from '../connectors/agent-links'
import type { ConnectorsService } from '../connectors/connectors-service'
import { openSlackAppCreation } from '../connectors/slack-app'
import {
  field,
  assertPid,
  assertKeys,
  assertTell,
  MAX_SECRET,
  assertAliases,
  assertBoolean,
  assertAgentApp,
  assertGenerate,
  assertAddToType,
  assertInProject,
  assertAddRequest,
  assertUpdateType,
  assertDescription,
  assertProjectPath,
  assertAvailability,
} from './connectors-validate'
import type { InvokeHandlers } from './handle'
import { assertOneOf } from './validate'

type ConnectorsChannels = Extract<keyof InvokeHandlers, `connectors:${string}`>

/**
 * Каналы коннекторов: проверить запрос, позвать ConnectorsService, вернуть состояние.
 * Приложения ИИ и создание Slack app - без сервиса: у них нет состояния.
 */
export const createConnectorsHandlers = (
  connectors: ConnectorsService,
): Pick<InvokeHandlers, ConnectorsChannels> => ({
  'connectors:get': () => connectors.getState(),
  'connectors:add': (request) => connectors.add(assertAddRequest(request)),
  'connectors:remove': ({ id }) => connectors.remove(field(id, 'id')),
  'connectors:addToType': (request) => connectors.addToType(assertAddToType(request)),
  'connectors:removeType': ({ typeId }) => connectors.removeType(field(typeId, 'typeId')),
  'connectors:updateType': (request) => connectors.updateType(assertUpdateType(request)),
  'connectors:signIn': ({ id }) => connectors.signIns.signIn(field(id, 'id')),
  'connectors:cancelSignIn': ({ id }) => connectors.signIns.cancel(field(id, 'id')),
  'connectors:signOut': ({ id }) => connectors.signIns.signOut(field(id, 'id')),
  'connectors:setEnabled': ({ id, enabled }) =>
    connectors.setEnabled(field(id, 'id'), assertBoolean(enabled, 'enabled')),
  'connectors:setToolEnabled': ({ id, tool, enabled }) =>
    connectors.setToolEnabled(
      field(id, 'id'),
      field(tool, 'tool'),
      assertBoolean(enabled, 'enabled'),
    ),
  'connectors:refresh': ({ id }) => connectors.refresh(field(id, 'id')),
  'connectors:setToken': ({ id, token }) =>
    connectors.signIns.setToken(field(id, 'id'), field(token, 'token', MAX_SECRET)),
  'connectors:setDescription': ({ id, description }) =>
    connectors.words.setDescription(field(id, 'id'), assertDescription(description)),
  'connectors:setAliases': ({ id, aliases }) =>
    connectors.words.setAliases(field(id, 'id'), assertAliases(aliases)),
  'connectors:setInProject': ({ id, projectPath, settings }) =>
    connectors.words.setInProject(
      field(id, 'id'),
      assertProjectPath(projectPath),
      assertInProject(settings),
    ),
  'connectors:setAvailability': ({ id, availability }) =>
    connectors.setAvailability(field(id, 'id'), assertAvailability(availability)),
  'connectors:importCandidates': () => connectors.imports.candidates(),
  'connectors:import': async ({ keys }) => {
    const { imported, skipped } = await connectors.imports.import(assertKeys(keys))

    return { state: connectors.getState(), imported, skipped }
  },
  'connectors:startAiJob': (request) => {
    connectors.ai.start(assertGenerate(request))

    return connectors.getState()
  },
  'connectors:tellAiJob': ({ id, text }) => {
    connectors.ai.tell(field(id, 'id'), assertTell(text))

    return connectors.getState()
  },
  'connectors:stopAiJob': ({ id }) => {
    connectors.ai.stop(field(id, 'id'))

    return connectors.getState()
  },
  'connectors:removeAiJob': ({ id }) => {
    connectors.ai.remove(field(id, 'id'))

    return connectors.getState()
  },
  'connectors:aiJobFeed': ({ id, earlier }) =>
    connectors.ai.feed(field(id, 'id'), assertBoolean(earlier, 'earlier')),
  'connectors:importGoogleApp': () => connectors.signIns.importGoogleApp(),
  'connectors:forgetGoogleApp': () => connectors.signIns.forgetGoogleApp(),
  'connectors:agentApps': () => installedAgentApps(),
  'connectors:openInAgentApp': ({ app, prompt }) =>
    openInAgentApp(assertAgentApp(app), field(prompt, 'prompt', MAX_AGENT_PROMPT)),
  'connectors:createSlackApp': () => openSlackAppCreation(),
  'connectors:revealBrowserExtension': () =>
    revealExtensionFolder(connectors.getState().browser.extensionDir),
  'connectors:openBrowserExtensions': () => openChromeExtensions(),
  'connectors:openDiskAccess': () => openDiskAccessSettings(),
  'connectors:restartBrowser': async ({ pid }) => {
    await connectors.debugBar.restart(assertPid(pid))

    return connectors.getState()
  },
  'connectors:cancelBrowserRestart': () => {
    connectors.debugBar.cancel()

    return connectors.getState()
  },
  'connectors:setOutside': async ({ enabled }) => {
    await connectors.outside.setEnabled(assertBoolean(enabled, 'enabled'))

    return connectors.getState()
  },
  'connectors:copyOutside': async ({ what }) => {
    const text = await connectors.outside.setupText(assertOneOf(what, OUTSIDE_COPIES, 'what'))

    if (text) await clipboard.writeText(text)

    return text !== null
  },
  'connectors:renewOutsideKey': async () => {
    await connectors.outside.renewKey()

    return connectors.getState()
  },
})
