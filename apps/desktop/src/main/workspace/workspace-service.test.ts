import { rm, mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { WorkspaceState } from '@shared/workspace'

import { JsonFile } from '../storage/json-file'
import { WorkspaceService } from './workspace-service'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'workspace-'))
})

afterEach(() => rm(dir, { recursive: true, force: true }))

describe('openExisting - проект уведомления (ADR 0256)', () => {
  it('папка есть - вкладка и активный проект; нет - остаётся тот, что был', async () => {
    const service = await WorkspaceService.load(
      new JsonFile<WorkspaceState>(join(dir, 'workspace.json')),
      join(dir, 'home'),
      () => undefined,
    )
    const other = join(dir, 'other')

    await mkdir(other)

    const opened = await service.openExisting(other)
    const active = opened.projects.find((project) => project.id === opened.activeProjectId)

    expect(active?.rootPath).toBe(other)
    expect(await service.openExisting(other)).toEqual(opened)
    expect(await service.openExisting(join(dir, 'gone'))).toBe(service.getState())
    expect(service.getState().activeProjectId).toBe(opened.activeProjectId)
  })
})
