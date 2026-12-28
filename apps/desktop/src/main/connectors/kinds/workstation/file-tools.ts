import { stringArg, ToolOutput, ArgumentError } from '../native-tools'
import type { NativeTool } from '../native-tools'
import { entryView } from '../../../attachments/attachment-desk'
import type { AttachmentDesk } from '../../../attachments/attachment-desk'
import type { ShelfEntry } from '../../../attachments/attachment-shelf'
import type { WorkstationPorts } from '../../../workstation/workstation-link'

/**
 * Файлы, которые уходят людям, в проекте с замком (ADR 0302): проверить и положить на полку, посмотреть
 * полку. Прикладывают их Browser (upload) и Computer Use (attach_file). В остальных проектах шлюз этих
 * инструментов не показывает (isGuardedOnly).
 */

const NOT_GUARDED =
  'This project sends any files: there is nothing to check here. Attach the file directly.'

const deskOf = (files: AttachmentDesk | null | undefined): AttachmentDesk => {
  if (!files) throw new ArgumentError(NOT_GUARDED)

  return files
}

/** Что модели делать дальше: проверенный файл ещё не одобрен человеком. */
const NEXT: Record<ShelfEntry['status'], string> = {
  ready:
    'The user now sees this file on a card in the chat. Look at the picture yourself too. Attach it with upload (browser) or attach_file (screen); a message with it goes only after the user, having seen the card, says so.',
  refused:
    'Not attachable. Find the right file, or tell the user what is wrong: they can allow this one on its card. Do not reword the description to get past the check.',
  unchecked:
    'Not attachable yet: nobody checked it. Try once more in a minute, or ask the user to look at the card and allow it there.',
}

export const FILE_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'check_file',
    description:
      "Check a file before it goes to other people: a message, an email, a form, a ticket. In this project only checked files can be attached. A copy goes on the project's shelf, another AI that has not seen this conversation compares it with your description, and the user sees a card with its first page. Files of keys and passwords are never taken. Changed the file - check it again. The answer has file (aw://attachment/...) for upload, attach_file and send, and path of the copy for tools of other connectors.",
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path of the file on this computer.' },
        what: {
          type: 'string',
          description:
            'What the file must be, precisely enough to tell a wrong or old one: "Invoice MZ4 for December 2026, USD 5,010", not "the invoice".',
        },
        recipient: {
          type: 'string',
          description: 'Who gets it and where: "Vlad Petrov, Teams chat of Norse".',
        },
      },
      required: ['path', 'what', 'recipient'],
    },
    run: async (args, _ports, call) => {
      const desk = deskOf(call.files)
      const entry = await desk.check(
        stringArg(args, 'path', true),
        stringArg(args, 'what', true),
        stringArg(args, 'recipient', true),
        call.signal,
      )
      const picture = await desk.pictureOf(entry)
      const view = {
        checked: true,
        ...entryView(entry, desk.pathOf(entry)),
        next: NEXT[entry.status],
      }

      return new ToolOutput({
        content: [
          { type: 'text', text: JSON.stringify(view, null, 2) },
          ...(picture ? [{ type: 'image' as const, data: picture, mimeType: 'image/jpeg' }] : []),
        ],
        ...(entry.status === 'ready' ? {} : { isError: true }),
      })
    },
  },
  {
    name: 'checked_files',
    description:
      "Files on this project's shelf: what each one is, who it is for and whether it passed the check. Copies stay for 30 days.",
    access: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: (_args, _ports, call) => {
      const desk = deskOf(call.files)

      return Promise.resolve({
        files: desk.list().map((entry) => entryView(entry, desk.pathOf(entry))),
      })
    },
  },
]
