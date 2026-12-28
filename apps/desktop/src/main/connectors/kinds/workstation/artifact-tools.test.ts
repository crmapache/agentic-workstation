import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach } from 'vitest'

import type { ArtifactsState } from '@shared/artifacts'

import type { SourceLaunch } from '../../connector-source'
import { artifactsPort } from '../../../artifacts/artifact-port'
import type { ArtifactsRuntime } from '../../../artifacts/artifact-setup'
import type { ArtifactKit } from '../../../artifacts/artifact-test-kit'
import { KIT_HOME, textPage, artifactKit } from '../../../artifacts/artifact-test-kit'
import { WorkstationLink } from '../../../workstation/workstation-link'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { createWorkstationSource } from './workstation-tools'

const APP = '/work/app'
const SITE = '/work/site'
const OUTSIDE: SourceLaunch = { id: 'l3', projectPath: '', workDir: '', conversationId: null }
const IN_APP: SourceLaunch = { id: 'l1', projectPath: APP, workDir: APP, conversationId: 'chat' }
const IN_SITE: SourceLaunch = { id: 'l2', projectPath: SITE, workDir: SITE, conversationId: null }

const kits: ArtifactKit[] = []
afterEach(() => Promise.all(kits.splice(0).map((kit) => kit.dispose())))

/** IDE с настоящими артефактами; остального инструментам страниц не нужно. */
const ideOf = async (allowed?: (path: string) => boolean) => {
  const kit = await artifactKit({ projects: { open: [APP, SITE] } })
  kits.push(kit)
  const state = (): ArtifactsState => ({ isReady: true, items: kit.service.cards(), writings: [] })
  const share = vi.fn(() => Promise.resolve({ ok: true as const, link: 'https://pages.test/k' }))
  const confirm = {
    share: vi.fn(() => Promise.resolve(true)),
    reply: vi.fn(() => Promise.resolve(true)),
  }
  const runtime = {
    service: kit.service,
    contents: kit.contents,
    owners: kit.owners,
    state,
    share,
  } as unknown as ArtifactsRuntime
  const port = artifactsPort(runtime, confirm, kit.dir)
  const link = new WorkstationLink()
  link.ports = {
    projects: {
      state: () => ({
        projects: [
          { id: 'home', name: 'Home', rootPath: KIT_HOME, home: true },
          ...[APP, SITE].map((rootPath) => ({ id: rootPath, name: rootPath.slice(6), rootPath })),
        ],
        activeProjectId: APP,
        recentProjects: [],
      }),
    },
    panels: () => [
      {
        provider: 'codex',
        getState: () => ({ conversations: [{ id: 'chat', title: 'Prices' }] }),
      },
    ],
    tasks: { view: () => ({ runs: [] }) },
    scenarios: { queuesView: () => ({ live: [] }) },
    artifacts: () => port,
  } as unknown as WorkstationPorts
  const source = createWorkstationSource(link, allowed)
  const call = async (name: string, args: object, launch = IN_APP) => {
    const result = await source.callTool(name, args as Record<string, unknown>, undefined, launch)
    const [part] = result.content
    const text = part?.type === 'text' ? part.text : ''

    return {
      text,
      isError: result.isError === true,
      json: () => JSON.parse(text) as Record<string, unknown>,
    }
  }

  return { kit, call, share, confirm }
}

describe('инструменты артефактов', () => {
  it('страница из файла встаёт на полку проекта разговора', async () => {
    const { kit, call } = await ideOf()
    const file = join(kit.dir, 'page.json')
    await writeFile(file, JSON.stringify(textPage('Week')))
    const saved = (await call('artifact_save', { file })).json()

    expect(saved).toMatchObject({
      title: 'Week',
      saved: true,
      link: `aw://artifact/${String(saved['id'])}`,
    })
    expect(kit.service.cards()).toMatchObject([{ title: 'Week', project: 'app', projects: [APP] }])
  })

  it('у страницы один проект: названный важнее разговора, правка из чужого чата его не меняет', async () => {
    const { kit, call } = await ideOf()
    const { id } = (await call('artifact_save', { page: textPage('Site'), project: 'site' })).json()
    await call('artifact_save', { id, page: textPage('Site 2') }, IN_APP)

    expect(kit.service.cards()).toMatchObject([{ title: 'Site 2', projects: [SITE] }])
    expect((await call('artifact_list', {})).json()['artifacts']).toEqual([])
    expect((await call('artifact_list', {}, IN_SITE)).json()['artifacts']).toMatchObject([{ id }])
    expect((await call('artifact_list', { all_projects: true })).json()['artifacts']).toHaveLength(
      1,
    )
  })

  it('страницу из корзины агент не видит в списке и не правит', async () => {
    const { kit, call } = await ideOf()
    const { id } = (await call('artifact_save', { page: textPage('Old') })).json()
    kit.service.trash([String(id)])
    const reply = await call('artifact_save', { id, page: textPage('New') })

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain('moved artifact')
    expect((await call('artifact_list', {})).json()['artifacts']).toEqual([])
  })

  it('снаружи IDE без проекта страница встаёт в Home', async () => {
    const { kit, call } = await ideOf()
    await call('artifact_save', { page: textPage('Loose') }, OUTSIDE)

    expect(kit.service.cards()).toMatchObject([{ title: 'Loose', projects: [KIT_HOME] }])
  })

  it('ошибка в странице - список мест, а не «неверный ввод»', async () => {
    const { call } = await ideOf()
    const reply = await call('artifact_save', {
      page: { title: 'x', blocks: [{ type: 'staats' }] },
    })

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain('Nothing was saved')
    expect(reply.text).toContain('did you mean "stats"?')
  })

  it('прочитал в файл, поправил, сохранил - та же страница, новая версия', async () => {
    const { kit, call } = await ideOf()
    const { id } = (await call('artifact_save', { page: textPage('One') })).json()
    const read = (await call('artifact_read', { id: `aw://artifact/${String(id)}` })).json()
    const file = String(read['file'])
    const page = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
    await writeFile(file, JSON.stringify({ ...page, title: 'Two' }))
    await call('artifact_save', { id, file, note: 'title' })

    expect(kit.service.cards()).toMatchObject([{ id, title: 'Two' }])
    expect(kit.service.versions(String(id))).toHaveLength(2)
    expect(page).not.toHaveProperty('assets')
  })

  it('страницу другого проекта закрытый проект не читает и не правит', async () => {
    const open = new Set([APP, SITE])
    const { call } = await ideOf((path) => open.has(path))
    const { id } = (await call('artifact_save', { page: textPage('Site') }, IN_SITE)).json()
    open.delete(SITE)

    expect((await call('artifact_read', { id })).isError).toBe(true)
    expect((await call('artifact_save', { id, page: textPage('x') })).isError).toBe(true)
    expect((await call('artifact_list', { all_projects: true })).json()['artifacts']).toEqual([])
  })

  it('ссылка всем - только после «да» человека', async () => {
    const { call, share, confirm } = await ideOf()
    const { id } = (await call('artifact_save', { page: textPage('Open') })).json()
    confirm.share.mockResolvedValueOnce(false)
    const refused = await call('artifact_share', { id, access: 'public' })

    expect(refused.isError).toBe(true)
    expect(share).not.toHaveBeenCalled()
    expect((await call('artifact_share', { id, access: 'public' })).json()).toMatchObject({
      public_link: 'https://pages.test/k',
    })
  })

  it('справка: правила, а по именам - поля блоков', async () => {
    const { call } = await ideOf()

    expect(String((await call('artifact_guide', {})).json()['guide'])).toContain('How to make one')
    expect(String((await call('artifact_guide', { blocks: ['stats'] })).json()['guide'])).toContain(
      '### stats',
    )
  })

  it('заметку автора к своей странице агент читает и закрывает без вопросов', async () => {
    const { kit, call, confirm } = await ideOf()
    const { id } = (await call('artifact_save', { page: textPage('Notes') })).json()
    const thread = '0f8fad5b-d9cb-469f-a165-70867728950e'
    const message = {
      id: '0f8fad5b-d9cb-469f-a165-70867728950f',
      uid: '',
      by: '',
      time: 0,
      text: 'shorter',
    }
    await kit.service.act(String(id), {
      act: 'add',
      thread: { id: thread, at: { block: 'One' }, message },
    })

    expect((await call('artifact_comments', { id })).json()['threads']).toMatchObject([
      {
        thread_id: thread,
        about: { block: 'One' },
        private: true,
        messages: [{ from: 'Max (the user)', text: 'shorter' }],
      },
    ])
    await call('artifact_reply', { id, thread, text: 'Done', resolve: true })
    expect(confirm.reply).not.toHaveBeenCalled()
    expect((await call('artifact_comments', { id })).json()['threads']).toEqual([])
  })

  it('ответ подписан тем, чей это разговор, и модель видит, что писал не человек', async () => {
    const { kit, call } = await ideOf()
    const { id } = (await call('artifact_save', { page: textPage('Notes') })).json()
    const thread = '0f8fad5b-d9cb-469f-a165-708677289510'
    const message = { id: crypto.randomUUID(), uid: '', by: '', time: 0, text: 'why?' }
    await kit.service.act(String(id), {
      act: 'add',
      thread: { id: thread, at: { block: 'One' }, message },
    })
    await call('artifact_reply', { id, thread, text: 'Because' })
    await call('artifact_reply', { id, thread, text: 'From outside' }, OUTSIDE)

    expect((await call('artifact_comments', { id })).json()['threads']).toMatchObject([
      {
        messages: [
          { from: 'Max (the user)' },
          { from: 'Codex (an AI agent, not the user)', text: 'Because' },
          { from: 'Agent (an AI agent, not the user)', text: 'From outside' },
        ],
      },
    ])
    expect(kit.service.threads(String(id))[0]?.messages[1]).toMatchObject({ ai: 'codex' })
  })

  it('от имени человека ответ уходит только после его «да» и без пометки ИИ', async () => {
    const { kit, call, confirm } = await ideOf()
    const { id } = (await call('artifact_save', { page: textPage('Notes') })).json()
    const thread = '0f8fad5b-d9cb-469f-a165-708677289511'
    const message = { id: crypto.randomUUID(), uid: '', by: '', time: 0, text: 'why?' }
    await kit.service.act(String(id), {
      act: 'add',
      thread: { id: thread, at: { block: 'One' }, message },
    })
    const answer = { id, thread, text: 'I like it', resolve: true, as_user: true }

    confirm.reply.mockResolvedValueOnce(false)
    expect((await call('artifact_reply', answer)).isError).toBe(true)
    expect(kit.service.threads(String(id))[0]).toMatchObject({ resolved: false })
    expect(kit.service.threads(String(id))[0]?.messages).toHaveLength(1)

    await call('artifact_reply', answer)
    // Даже в заметке: другой агент прочтёт эти слова как просьбу человека.
    expect(confirm.reply).toHaveBeenLastCalledWith({
      title: 'Notes',
      text: 'I like it',
      by: 'Max',
      asUser: true,
      isPublic: false,
    })
    expect(kit.service.threads(String(id))[0]?.messages[1]).not.toHaveProperty('ai')
    expect((await call('artifact_comments', { id, all: true })).json()['threads']).toMatchObject([
      { resolved: true, messages: [{}, { from: 'Max (the user)', text: 'I like it' }] },
    ])
  })

  it('под словами гостя вопрос говорит, чьим именем ответ увидят все', async () => {
    const { kit, call, confirm } = await ideOf()
    const { id } = (await call('artifact_save', { page: textPage('Plan') })).json()
    const thread = '0f8fad5b-d9cb-469f-a165-708677289512'
    const said = { id: crypto.randomUUID(), uid: 'g1', by: 'Anna', time: 1, text: 'Why?' }
    const act = vi.fn(() => Promise.resolve())
    kit.service.connectSite({
      threads: () => [{ id: thread, at: { block: 'One' }, messages: [said] }],
      act,
    } as unknown as Parameters<typeof kit.service.connectSite>[0])

    await call('artifact_reply', { id, thread, text: 'Fixed' })
    expect(confirm.reply).toHaveBeenLastCalledWith(
      expect.objectContaining({ by: 'Codex', asUser: false, isPublic: true }),
    )
    await call('artifact_reply', { id, thread, text: 'Agreed', as_user: true })
    expect(confirm.reply).toHaveBeenLastCalledWith(
      expect.objectContaining({ by: 'Max', asUser: true, isPublic: true }),
    )
    expect(act.mock.calls).toMatchObject([
      [id, { message: { by: 'Codex', ai: 'codex' } }],
      [id, { message: { by: 'Max', uid: 'owner' } }],
    ])
    expect(act.mock.lastCall).not.toHaveProperty([1, 'message', 'ai'])
  })
})
