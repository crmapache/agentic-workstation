import { booleanArg } from '../native-tools'
import type { NativeCall } from '../native-tools'
import { secretArg } from '../browser/browser-secret'
import { macFocusedHides } from '../../../computer/ax-element'
import type { ComputerAgent, ComputerAnswer } from '../../../computer/computer-agent'
import { SecretError } from '../../../secrets/secret-access'
import { stepOf, deskCall } from './computer-args'

/** Прячет ли поле с фокусом набранное: на маке - доступностью, на Windows не узнать. */
const focusedHides = (): boolean | null => {
  if (process.platform !== 'darwin') return null

  try {
    return macFocusedHides()
  } catch (error) {
    console.warn('[secrets] поле с фокусом не прочиталось', error)

    return null
  }
}

/**
 * Секрет хранилища на экран рукой Computer Use (ADR 0168): значение печатает главный процесс,
 * модель получает снимок и «набрано», без числа знаков. Секрет - только в поле, которое прячет
 * набранное (поле пароля): обычное поле показало бы значение на следующем снимке, туда - только
 * после «да» человека (shown, SecretAccess). Логин и открытые поля - без вопроса: модель их и так
 * видит.
 */
export const typeSecretOnScreen = async (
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
  const signal = call.signal ?? new AbortController().signal
  const hides = focusedHides()
  const resolved = await access.resolve(
    caller,
    secret,
    {
      purpose: 'screen',
      where: hides ? 'a password field on screen' : 'a field on screen',
      shown: hides !== true,
    },
    signal,
  )
  const what = `${resolved.label} of "${resolved.entry.title}"`

  if (/[\r\n]/.test(resolved.value)) throw new SecretError(`The ${what} has several lines.`)

  const typed = await agent.type(
    deskCall(call, stepOf(args, 'type')),
    resolved.value,
    booleanArg(args, 'submit', false),
  )

  // Ответ руки говорит число набранных знаков - длину секрета модели знать незачем.
  return typed.isRefusal ? typed : { ...typed, text: `Typed the ${what}.` }
}
