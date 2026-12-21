import { z } from 'zod'

import { PROJECT_KEY } from './command-fields'

/**
 * Путь файла от корня проекта - каким его назвала IDE в списке изменений. Разбирает и проверяет его
 * всё равно IDE: файл ищется в её свежем списке, а не открывается по присланному пути.
 */
const CHANGED_PATH = z.string().min(1).max(4_096)

/**
 * Изменения проекта с телефона (ADR 0261): что поменялось с последнего коммита, разница одного файла и
 * кнопка Commit and push шапки окна. Веток, отката, выбора файлов и своего сообщения нет: кнопка
 * та же, что в окне, - всё одним коммитом, сообщение пишет ИИ, push без force.
 */
export const GIT_ARGS = {
  'git.changes': z.object({ projectKey: PROJECT_KEY }),
  'git.diff': z.object({ projectKey: PROJECT_KEY, path: CHANGED_PATH }),
  'git.commitPush': z.object({ projectKey: PROJECT_KEY }),
} as const

export const GIT_LIMITS: Readonly<Record<keyof typeof GIT_ARGS, number>> = {
  'git.changes': 30,
  'git.diff': 60,
  'git.commitPush': 3,
}
