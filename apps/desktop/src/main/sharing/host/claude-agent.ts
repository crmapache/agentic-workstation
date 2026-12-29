import { join } from 'node:path'

import { SESSION, parseClaudeRequest } from '../claude-request'
import { parseGateway } from '../guest-request'
import type { HostAgentStart } from '../host-desk'
import type { ClaudeCli } from '../../claude/cli/cli-locator'
import { ClaudeMeter } from './claude-meter'
import { claudePlaces, claudeRecipe } from './claude-recipe'
import { transcriptFile, transcriptPlace } from './claude-transcript'
import { HostProcess } from './host-process'
import { HostRefusal } from './host-refusal'
import { answerJournal } from './journal-desk'
import { mouthTo } from './tunnel-mouth'

export type ClaudeHostPlace = {
  root: string
  /** Claude Code и хранилище входа аккаунта (пусто - обычный); аккаунта больше нет - null. */
  account: (accountId: string) => Promise<{ cli: ClaudeCli; drawer: string } | null>
}

/** Вопрос гостя о переписке сессии. */
const answerSession = async (
  place: ClaudeHostPlace,
  { key, channel, request }: HostAgentStart,
): Promise<void> => {
  const { sessionId, guestDir } = request

  if (typeof sessionId !== 'string' || !SESSION.test(sessionId) || typeof guestDir !== 'string') {
    return channel.close({ reason: 'protocol', code: null })
  }

  const { config, cwd } = await claudePlaces(join(place.root, key.id), guestDir)

  answerJournal(channel, request, transcriptPlace(transcriptFile(config, cwd, sessionId), cwd))
}

/** Поднять Claude Code для гостя: туннель к его шлюзу (руки и коннекторы), чистый профиль, забор. */
export const startClaudeAgent = async (
  place: ClaudeHostPlace,
  start: HostAgentStart,
): Promise<void> => {
  const { key, channel, spend, refusal } = start

  if (start.request['ask'] !== undefined) return answerSession(place, start)

  const request = parseClaudeRequest(start.request)
  const asked = parseGateway(start.request['gateway'])
  const account = await place.account(key.accountId)

  if (!asked) throw new HostRefusal('This version of the app cannot use the shared account.')
  if (!account) throw new HostRefusal('Claude Code is not available on the other computer.')

  const gateway = await mouthTo(start, 'gateway')

  const recipe = await claudeRecipe(
    {
      cli: account.cli,
      root: join(place.root, key.id),
      drawer: account.drawer,
      request,
      gateway: {
        entries: asked.servers.map((name) => ({
          name,
          url: `http://127.0.0.1:${gateway.port}/mcp/${name}`,
        })),
        token: asked.token,
        allowed: asked.allowed,
        port: gateway.port,
      },
    },
    await claudePlaces(join(place.root, key.id), request.guestDir),
  )

  // Пока профиль готовился, ключ могли отозвать: процесс без канала гасить было бы некому.
  if (!channel.isOpen) return void (await recipe.cleanUp())

  const meter = new ClaudeMeter()
  const process = new HostProcess(channel, recipe, {
    onAgent: (message) => {
      const spent = meter.read(message)

      if (spent) spend(spent)
    },
    refusal,
  })

  void process.closed.then(() => recipe.cleanUp())
}
