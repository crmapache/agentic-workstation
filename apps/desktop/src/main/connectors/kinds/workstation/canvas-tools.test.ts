import { it, expect, describe } from 'vitest'

import type { ArtifactCard, ArtifactVersion } from '@shared/artifacts'

import { ToolOutput } from '../native-tools'
import type { NativeCall } from '../native-tools'
import type { CanvasCheck, CanvasOutcome, CanvasRequest } from '../../../artifacts/canvas-desk'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { CANVAS_TOOLS } from './canvas-tools'

const ID = '25f03abb-7856-4cd0-9098-276e3e13d387'
const OUTSIDE = { launch: null, signal: undefined } as unknown as NativeCall
const REPORT = {
  problems: [],
  notes: [],
  pages: [{ width: 390, height: 900 }],
  shots: [],
  cover: null,
}

const desk = (outcome: CanvasOutcome = { ok: true, id: ID, version: 'v2', report: REPORT }) => {
  const checks: CanvasCheck[] = []
  const saves: CanvasRequest[] = []
  const ports = {
    projects: {
      state: () => ({
        projects: [{ id: 'home', name: 'home', rootPath: '/home/.aw/home', home: true }],
        recentProjects: [],
        activeProjectId: 'home',
      }),
    },
    panels: () => [],
    artifacts: () => ({
      has: (id: string) => id === ID,
      isTrashed: () => false,
      card: () => ({ title: 'Card variants' }) as ArtifactCard,
      versions: () => [{ id: 'v2', number: 2 }] as ArtifactVersion[],
      checkCanvas: (request: CanvasCheck) => {
        checks.push(request)

        return Promise.resolve({
          ...REPORT,
          shots: [{ width: 390, height: 900, from: 0, jpeg: Buffer.from('jpeg') }],
        })
      },
      saveCanvas: (request: CanvasRequest) => {
        saves.push(request)

        return Promise.resolve(outcome)
      },
    }),
  } as unknown as WorkstationPorts
  const run = (name: string, args: Record<string, unknown>) => {
    const tool = CANVAS_TOOLS.find((one) => one.name === name)
    if (!tool) throw new Error(name)

    return tool.run(args, ports, OUTSIDE)
  }

  return { checks, saves, run }
}

describe('инструменты холста', () => {
  it('проверка отвечает словами и картинкой, без просьбы снимает обычный монитор', async () => {
    const { checks, run } = desk()
    const answer = await run('canvas_check', { folder: '/tmp/page', hash: '#b', click: '.menu' })
    if (!(answer instanceof ToolOutput)) throw new Error('не картинка')

    expect(answer.result.content.map(({ type }) => type)).toEqual(['text', 'image'])
    expect(checks[0]).toMatchObject({ shots: [1440], hash: 'b', clicks: ['.menu'], from: 0 })
    await expect(run('canvas_check', { folder: '/tmp/page', widths: [100] })).rejects.toThrow('280')
  })

  it('сохранение говорит номер версии и основу следующей правки, карточка узнаётся по ответу', async () => {
    const { saves, run } = desk()
    const answer = await run('canvas_save', { folder: '/p', id: `aw://artifact/${ID}`, base: 'v1' })

    expect(answer).toMatchObject({ id: ID, saved: true, version: 'v2', version_number: 2 })
    expect(saves[0]).toMatchObject({ id: ID, base: 'v1', project: null, author: 'ai' })
  })

  it('отказ - списком того, что починить', async () => {
    const { run } = desk({ ok: false, problems: ['script error: x', 'img/a.png: the page asks'] })

    await expect(run('canvas_save', { folder: '/p', title: 'T' })).rejects.toThrow(
      /Nothing was saved[\s\S]*- script error: x\n- img\/a.png/,
    )
  })
})
