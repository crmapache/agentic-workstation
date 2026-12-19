import { booleanArg } from '../native-tools'
import type { NativeCall } from '../native-tools'
import { secretArg } from '../browser/browser-secret'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import type { KeyTarget } from '../../../computer/key-target'
import type { SecretDecide } from '../../../computer/secret-typing'
import { SecretError } from '../../../secrets/secret-access'
import { stepOf, deskCall } from './computer-args'

/** Куда идёт секрет словами журнала записи и карточки человеку. */
const whereOf = ({ app, field }: KeyTarget): string => {
  const name = app?.name || 'an app'

  if (field === 'hides') return `a password field in ${name}`

  return field === 'shows' ? `an open field in ${name}` : `a field in ${name} the IDE cannot read`
}

/**
 * Секрет хранилища на экран рукой Computer Use (ADR 0168, 0173): значение печатает главный
 * процесс, модель получает снимок и «набрано», без числа знаков. Поле пароля (по доступности, а
 * где она поля не видит - по Secure Event Input приложения) - без вопроса; поле, которое
 * показывает набранное или которое IDE не прочла, - только после «да» человека (SecretAccess).
 * Решение и вопрос идут внутри хода агента: ответ человека ход не ломает (secret-typing.ts).
 * Логин и открытые поля - без вопроса: модель их и так видит.
 */
export const typeSecretOnScreen = (
  args: Record<string, unknown>,
  agent: ComputerAgent,
  call: NativeCall,
): Promise<ComputerAnswer> => {
  const secret = secretArg(args['secret'])
  const access = call.secrets?.access

  if (!secret) throw new SecretError('"secret" is { entry, field } from vault_list.')
  if (!access || !call.launch)
    throw new SecretError('The vault is not available in this conversation.')

  const caller = {
    projectPath: call.launch.projectPath,
    conversationId: call.launch.conversationId,
  }
  const decide: SecretDecide = async (target, signal) => {
    const resolved = await access.resolve(
      caller,
      secret,
      {
        purpose: 'screen',
        where: whereOf(target),
        screen: {
          field: target.field,
          app: target.app?.id ?? null,
          appName: target.app?.name ?? '',
        },
      },
      signal,
    )
    const what = `${resolved.label} of "${resolved.entry.title}"`

    if (/[\r\n]/.test(resolved.value)) throw new SecretError(`The ${what} has several lines.`)

    return { value: resolved.value, what, asked: resolved.asked }
  }

  return agent.typeSecret(
    deskCall(call, stepOf(args, 'type')),
    decide,
    booleanArg(args, 'submit', false),
  )
}
