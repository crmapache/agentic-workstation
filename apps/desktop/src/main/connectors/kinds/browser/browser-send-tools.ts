import { stat } from 'node:fs/promises'
import { basename, isAbsolute } from 'node:path'

import { stringArg, booleanArg, ArgumentError, stringListArg } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { BrowserAgent } from '../../../browser/browser-agent'
import { BrowserError } from '../../../browser/browser-error'
import type { HeldTab } from '../../../browser/browser-sessions'
import { REF_PATTERN } from '../../../browser/frame-refs'
import type { Page } from '../../../browser/page'
import { click, press } from '../../../browser/page-actions'
import { dropFiles, attachFiles, fillFileInput } from '../../../browser/page-files'
import { draftFor, markRead, forgetDraft, readSendState } from '../../../browser/page-send'
import type { AttachedFile } from '../../../browser/page-send'
import {
  judgeSend,
  NO_APPROVAL,
  FILES_PROPERTY,
  APPROVAL_PROPERTY,
} from '../../../send-gate/send-check'
import type { Draft } from '../../../send-gate/send-drafts'
import { waitSent } from '../../../send-gate/send-sent'
import { normalizeMessage } from '../../../send-gate/send-text'
import { act } from './browser-act'
import {
  refArg,
  schema,
  tabArg,
  filesArg,
  agentCall,
  REF_PROPERTY,
  TAB_PROPERTY,
} from './browser-args'

/**
 * Отправка из Chrome человека (ADR 0040, 0240) - ступень `outbound`: её включает человек. Загрузка
 * уносит файл с этой машины на сайт. send - единственный путь отправить сообщение людям: прямо
 * перед нажатием он сверяет поле с одобренным текстом знак в знак, вложения у поля с одобренными
 * файлами и переписку с той, что модель прочла до набора, и жмёт без паузы между сверкой и
 * нажатием. Обычные клик, Enter и submit отправку не делают (browser-send-guards.ts).
 */

/** Клавиши, которыми поле само отправляет набранное. */
const SEND_KEYS = ['Enter', 'ControlOrMeta+Enter'] as const

/** Ссылка снимка из аргумента с другим именем (field, button). */
const refNamed = (args: Record<string, unknown>, key: string): string | undefined => {
  const value = args[key]

  if (value === undefined || value === null || value === '') return undefined

  if (typeof value === 'string' && REF_PATTERN.test(value.trim())) return value.trim()

  throw new ArgumentError(`"${key}" must be an element ref from the latest snapshot, like e12.`)
}

/** Записать положенные в поле файлы: путь, размер и время правки - версию, которая ушла. */
const rememberAttached = async (tab: HeldTab, files: readonly string[]) => {
  const added = await Promise.all(
    files.map(async (path) => {
      const info = await stat(path)

      return { path, size: info.size, mtimeMs: info.mtimeMs }
    }),
  )

  tab.attachedFiles = [...(tab.attachedFiles ?? []), ...added]
}

/**
 * Версии одобренных файлов против положенных в поле загрузкой: файл с тем же именем пришёл из
 * другой папки или поменялся на диске после загрузки - в поле не та версия. Файлы, положенные
 * окном выбора (Computer Use), здесь не видны: их сверяет только имя у поля.
 */
const versionRefusal = async (
  files: readonly string[],
  attached: readonly AttachedFile[],
): Promise<string | null> => {
  for (const file of files.filter((one) => isAbsolute(one))) {
    const info = await stat(file).catch(() => null)

    if (!info?.isFile()) return `"${file}" is not an existing file.`

    const same = attached.filter((one) => basename(one.path) === basename(file))

    if (same.length && !same.some((one) => one.path === file)) {
      return `The attached ${basename(file)} came from ${same[0]?.path ?? ''}, not from the approved ${file}. Remove it and attach the approved file.`
    }

    const mine = same.find((one) => one.path === file)

    if (mine && (mine.size !== info.size || mine.mtimeMs !== info.mtimeMs)) {
      return `${file} changed on disk after it was attached, so the attached copy is an older version. Remove it and attach the file again.`
    }
  }

  return null
}

/**
 * Файлы, которые IDE сама положила на страницу, а send их не назвал (ADR 0302). Страница показывает
 * превью без имени, и обычная сверка лишний файл не увидит, но в проекте с замком известно, что там.
 */
const unlisted = (tab: HeldTab, files: readonly string[]): string[] =>
  (tab.attachedFiles ?? []).map(({ path }) => path).filter((path) => !files.includes(path))

const hiddenRefusal = (paths: readonly string[]): string =>
  `You attached ${paths.map((path) => basename(path)).join(', ')} here, and the page shows an attachment without a name, but files does not list it. Nothing was sent: list it if the user approved it, or remove it from the message.`

/** Поле после нажатия: держит то же сообщение - оно могло не уйти. */
const STILL_THERE =
  'The field still holds the message, so it may not have gone. Take a snapshot and see whether it is in the conversation before anything else: never send it twice.'

const sendTool: NativeTool<BrowserAgent> = {
  name: 'send',
  description:
    "Send a message or comment to people that the user approved - the way to send one: the send button (button, a ref) or the field's send key (key). Type the message first with type or fill. Right before the press it checks: the field holds exactly text, character for character; next to it are exactly the approved files; nothing new came into the conversation since your last snapshot before typing. Anything off - nothing is sent and the answer says what. New messages from people - tell the user and send only after they approve again; the new lines are something else - call send again, the approval stands.",
  access: 'outbound',
  inputSchema: schema(
    {
      ...TAB_PROPERTY,
      field: { type: 'string', description: 'Ref of the message field from the latest snapshot.' },
      text: { type: 'string', description: 'The whole message exactly as the user approved it.' },
      button: { type: 'string', description: 'Ref of the send button from the latest snapshot.' },
      key: {
        type: 'string',
        enum: [...SEND_KEYS],
        description: 'Instead of button: the key that sends from this field.',
      },
      ...FILES_PROPERTY,
      ...APPROVAL_PROPERTY,
    },
    ['field', 'text', 'approval'],
  ),
  run: async (args, agent, call) => {
    if (call.launch?.pin) throw new ArgumentError('This run may not send messages.')

    if (!stringArg(args, 'approval')) throw new ArgumentError(NO_APPROVAL)

    const field = refNamed(args, 'field')
    const button = refNamed(args, 'button')
    const key = SEND_KEYS.find((one) => one === args['key'])
    const text = typeof args['text'] === 'string' ? args['text'] : ''
    const named = stringListArg(args, 'files')

    if (!field) throw new ArgumentError('"field" is required: the ref of the message field.')

    if (!text.trim()) throw new ArgumentError('"text" is required: the approved message.')

    if (Boolean(button) === Boolean(key)) {
      throw new ArgumentError('Pass one of "button" (the send button ref) or "key".')
    }

    // В проекте с замком уходят только копии с полки, чьи карточки человек уже видел (ADR 0302).
    const files = call.files
      ? (await call.files.takeApproved(named)).map((entry) => call.files?.pathOf(entry) ?? '')
      : named
    const page = await agent.page(agentCall(call), tabArg(args))
    const draft = draftFor(page.tab, text)
    const version = await versionRefusal(files, page.tab.attachedFiles ?? [])

    if (version) throw new BrowserError('bad-request', `${version} Nothing was sent.`)

    const verify = async () => {
      const state = await readSendState(page, field, button)

      if (key && !state.focused) {
        throw new BrowserError(
          'bad-request',
          'The message field is not focused, so the key would go elsewhere. Nothing was sent: click the field first, or send with its button.',
        )
      }

      const hidden = call.files && state.unnamed > 0 ? unlisted(page.tab, files) : []

      if (hidden.length) throw new BrowserError('bad-request', hiddenRefusal(hidden))

      const verdict = judgeSend({
        approved: text,
        field: state.text,
        files,
        shownFiles: state.shownFiles,
        unnamedPreviews: state.unnamed,
        before: draft?.lines ?? null,
        after: state.conversation,
      })

      if (verdict.ok) return

      // Новые строки модель теперь видит - в ответе отказа; следующий send сравнит уже с ними.
      if (verdict.isNews) markRead(page.tab, draft, text, state.conversation)

      throw new BrowserError('bad-request', verdict.reason)
    }

    // Сначала - без руки: не то сразу видно, курсор никуда не едет.
    await verify()

    let clicked = ''
    const result = await act(page, async () => {
      if (button) {
        clicked = await click(page, { ref: button }, { beforePress: () => verify() })
      } else if (key) {
        await verify()
        await press(page, [key])
      }
    })

    return {
      ...(await outcome(page, field, text, draft)),
      ...(clicked ? { clicked } : {}),
      ...result,
    }
  },
}

/**
 * Что стало с полем после нажатия: пусто или ушло со страницы - сообщение ушло, черновик закрыт;
 * держит то же дольше, чем сайты отправляют (waitSent), - могло не уйти, черновик остаётся.
 */
const outcome = async (page: Page, field: string, text: string, draft: Draft | null) => {
  const holds = async () => {
    const after = await readSendState(page, field, undefined).catch(() => null)

    return after !== null && normalizeMessage(after.text) === normalizeMessage(text)
  }

  if (!(await waitSent(holds, (ms) => page.motion.sleep(ms, page.signal)))) {
    return { sent: false, note: STILL_THERE }
  }

  forgetDraft(page.tab, draft)

  return { sent: true }
}

/**
 * Загрузка в обычном проекте - в поле файла и только из папки разговора; в проекте с замком (ADR 0302) -
 * любой проверенный файл с полки: в поле, по кнопке загрузки, на просьбу страницы или перетаскиванием.
 */
const uploadTool: NativeTool<BrowserAgent> = {
  name: 'upload',
  description:
    "Attach files to a page - no system file dialog. files: absolute paths inside this conversation's project folder, into a file input (ref). In a project that sends only checked files: files from check_file (aw://attachment/...), and ref may also be the page's upload button - it is clicked and gets the files; without ref - the page already asked for a file; drop: true - drop them on ref (a message field, a drop area). Some sites send a file the moment it is attached: there the user approves first.",
  access: 'outbound',
  inputSchema: schema(
    {
      ...TAB_PROPERTY,
      ...REF_PROPERTY,
      files: { type: 'array', items: { type: 'string' } },
      drop: { type: 'boolean' },
    },
    ['files'],
  ),
  run: async (args, agent, call) => {
    const at = agentCall(call)
    const desk = call.files
    const ref = refArg(args)
    const isDrop = booleanArg(args, 'drop', false)

    if (!ref && (isDrop || !desk)) throw new ArgumentError('"ref" is required.')

    const files = desk
      ? (await desk.take(namedFiles(args))).map((entry) => desk.pathOf(entry))
      : await filesArg(args, at.workDir)
    const page = await agent.page(at, tabArg(args))
    const result = await act(page, async () => {
      if (isDrop && ref) return dropFiles(page, ref, files)
      if (desk) return attachFiles(page, ref, files)
      if (ref && !(await fillFileInput(page, ref, files))) {
        throw new BrowserError('bad-request', `Element ${ref} is not a file input.`)
      }
    })

    await rememberAttached(page.tab, files)

    return { ...result, attached: files.map((file) => basename(file)), check: CHECK_ATTACHED }
  },
}

const CHECK_ATTACHED = 'Take a snapshot: each file must show next to the field, and no other one.'

const namedFiles = (args: Record<string, unknown>): string[] => {
  const files = stringListArg(args, 'files')

  if (!files.length) throw new ArgumentError('"files" must name files from check_file.')

  return files
}

export const BROWSER_SEND_TOOLS: NativeTool<BrowserAgent>[] = [uploadTool, sendTool]
