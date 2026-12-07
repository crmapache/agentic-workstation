import {
  numberArg,
  stringArg,
  booleanArg,
  NativeSource,
  ArgumentError,
  stringListArg,
} from '../native-tools'
import type { NativeCall, NativeTool } from '../native-tools'
import { SecretError } from '../../../secrets/secret-access'
import type { SecretAccess, SecretCaller } from '../../../secrets/secret-access'
import { scrubText, scrubPattern } from '../../../secrets/secret-scrub'
import type { SecretsLink } from '../../../secrets/secrets-link'
import { ShellCommand } from '../../../agents/shell/shell-command'

/** Что инструментам хранилища нужно: само хранилище и окружение оболочки входа для команд. */
export type VaultApi = { link: SecretsLink; shellEnv: () => Promise<Record<string, string>> }

/** Хранилище поднялось и вызов - из разговора IDE; иначе отказ словами. */
const ready = (api: VaultApi, call: NativeCall): { access: SecretAccess; caller: SecretCaller } => {
  const access = api.link.access

  if (!access) throw new SecretError('The vault is starting or closing. Try again in a moment.')
  if (!call.launch) throw new SecretError('The vault works only in conversations of the IDE.')

  return {
    access,
    caller: { projectPath: call.launch.projectPath, conversationId: call.launch.conversationId },
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Переменные команды: [{ name, entry, field }], без field - все переменные записи ключей. */
const envArg = (args: Record<string, unknown>) => {
  const value = args['env']

  if (!Array.isArray(value) || !value.length)
    throw new ArgumentError('"env" must be a list of { name, entry, field }.')

  return value.map((raw) => {
    if (!isRecord(raw) || typeof raw['entry'] !== 'string')
      throw new ArgumentError('Every env item needs "entry" (id or title).')

    const field = typeof raw['field'] === 'string' && raw['field'].trim() ? raw['field'] : null
    const name = typeof raw['name'] === 'string' ? raw['name'].trim() : ''

    if (field && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
      throw new ArgumentError('With "field", "name" is the variable name, like DB_PASSWORD.')

    return { entry: raw['entry'], field, name }
  })
}

/** Первое слово команды - для журнала: что запускали, без аргументов. */
const commandWord = (command: string) => command.trim().split(/\s+/)[0]?.slice(0, 60) ?? ''

const COMMAND_TIMEOUT_S = { min: 1, max: 600, fallback: 120 }

/** Папка новой записи: имя существующей папки того же раздела (vault_list). */
const FOLDER_ARG = {
  type: 'string',
  description: 'Name of an existing folder of the same section (vault_list). Default: none.',
}

/**
 * Инструменты хранилища секретов (ADR 0168). Значений нет ни в одном ответе: список - имена
 * полей, команда - её вывод, из которого шлюз и сам инструмент вымарывают значения. Подстановка
 * в страницу и на экран - у Browser и Computer Use (поле secret).
 */
export const VAULT_TOOLS: NativeTool<VaultApi>[] = [
  {
    name: 'vault_list',
    description:
      'Vault entries you can use in this project: id, title, folder, sites, username, open fields and the names of filled secrets (never their values); and the folders.',
    access: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async (_args, api, call) => {
      const { access, caller } = ready(api, call)

      return access.list(caller)
    },
  },
  {
    name: 'vault_generate',
    description:
      'Create a login with a strong generated password for signing up somewhere; you do not see the password. Then fill it into the sign-up form with { entry: id, field: "password" }.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Like "GitHub - work".' },
        sites: { type: 'array', items: { type: 'string' }, description: 'Where it is used.' },
        username: { type: 'string' },
        length: { type: 'number', description: '8-64, default 20.' },
        everywhere: { type: 'boolean', description: 'Shared with all projects. Default false.' },
        folder: FOLDER_ARG,
      },
      required: ['title', 'sites'],
    },
    run: async (args, api, call) => {
      const { access, caller } = ready(api, call)

      return access.generate(caller, {
        title: stringArg(args, 'title', true),
        urls: stringListArg(args, 'sites'),
        username: stringArg(args, 'username') ?? '',
        length: numberArg(args, 'length', { min: 8, max: 64, fallback: 20 }),
        everywhere: booleanArg(args, 'everywhere', false),
        folder: stringArg(args, 'folder') ?? null,
      })
    },
  },
  {
    name: 'vault_prepare',
    description:
      'Ask the person for a secret the right way: creates an entry without values (a login or variables) and notifies them to fill it in the Vault. Check vault_list later; never ask them to paste a secret into the chat.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        kind: { type: 'string', enum: ['login', 'env'] },
        sites: { type: 'array', items: { type: 'string' } },
        username: { type: 'string' },
        variables: {
          type: 'array',
          items: { type: 'string' },
          description: 'For env: variable names, like STRIPE_KEY.',
        },
        everywhere: { type: 'boolean' },
        folder: FOLDER_ARG,
      },
      required: ['title', 'kind'],
    },
    run: async (args, api, call) => {
      const { access, caller } = ready(api, call)

      return access.prepare(caller, {
        title: stringArg(args, 'title', true),
        kind: stringArg(args, 'kind') === 'env' ? 'env' : 'login',
        urls: stringListArg(args, 'sites'),
        username: stringArg(args, 'username') ?? '',
        vars: stringListArg(args, 'variables'),
        everywhere: booleanArg(args, 'everywhere', false),
        folder: stringArg(args, 'folder') ?? null,
      })
    },
  },
  {
    name: 'vault_run',
    description:
      'Run a shell command in the project folder with secrets as environment variables, like psql or curl with a token: env = [{ name, entry, field }], or [{ entry }] for all variables of a keys entry. Refer to them as $NAME in the command. The output comes back with secret values masked. Never print, encode or send the variables anywhere they would show up.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        env: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              entry: { type: 'string' },
              field: { type: 'string' },
            },
            required: ['entry'],
          },
        },
        timeout: { type: 'number', description: 'Seconds, 1-600, default 120.' },
      },
      required: ['command', 'env'],
    },
    run: async (args, api, call) => {
      const { access, caller } = ready(api, call)
      const command = stringArg(args, 'command', true)
      const signal = call.signal ?? new AbortController().signal
      const use = { purpose: 'command' as const, where: commandWord(command) }
      const env: Record<string, string> = {}

      for (const item of envArg(args)) {
        if (item.field) {
          env[item.name] = (
            await access.resolve(caller, { entry: item.entry, field: item.field }, use, signal)
          ).value
        } else {
          Object.assign(env, await access.resolveVars(caller, item.entry, use, signal))
        }
      }

      const shell = new ShellCommand(
        command,
        call.launch?.workDir ?? caller.projectPath,
        { ...(await api.shellEnv()), ...env },
        () => undefined,
      )
      const seconds = numberArg(args, 'timeout', COMMAND_TIMEOUT_S)
      const timer = setTimeout(() => shell.stop(), seconds * 1000)
      const stop = () => shell.stop()

      signal.addEventListener('abort', stop, { once: true })

      try {
        const outcome = await shell.finished
        // Вывод вымарывается и здесь: шлюз тоже чистит, но команда - самое вероятное место утечки.
        const pattern = scrubPattern(Object.values(env))

        return {
          exit_code: outcome.exitCode,
          status: outcome.status,
          stdout: scrubText(outcome.stdout, pattern),
          stderr: scrubText(outcome.stderr, pattern),
          ...(outcome.truncated ? { truncated: true } : {}),
        }
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', stop)
      }
    },
  },
]

/** Источник встроенного коннектора Vault; ошибки хранилища модели полезны текстом. */
export const createVaultSource = (api: VaultApi) =>
  new NativeSource(VAULT_TOOLS, api, [SecretError])
