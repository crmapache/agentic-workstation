import { stringArg, ArgumentError } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import { schema, stepOf, deskCall } from './computer-args'

/**
 * Приложить проверенный файл в приложении (ADR 0302): есть только в проекте, откуда уходят одни
 * проверенные файлы. Окно выбора открывает модель кнопкой приложения, а файл в нём выбирает IDE.
 */
export const computerAttachTool = (
  answer: (result: ComputerAnswer) => unknown,
  after: string,
): NativeTool<ComputerAgent> => ({
  name: 'attach_file',
  description: `Attach a checked file in an app: first click the app's attach button so that the system file dialog is open, then call this - the IDE picks the file in the dialog. file is one from check_file (aw://attachment/...). One file per dialog. Some apps send a file the moment it is picked: there the user approves first. ${after}`,
  access: 'outbound',
  inputSchema: schema({ file: { type: 'string' } }, ['file']),
  run: async (args, agent, call) => {
    if (!call.files) {
      throw new ArgumentError(
        'This project sends any files: pick the file in the dialog yourself, by its full path.',
      )
    }

    const [entry] = await call.files.take([stringArg(args, 'file', true)])

    if (!entry) throw new ArgumentError('"file" is required.')

    return answer(
      await agent.attach(
        deskCall(call, stepOf(args, 'attach_file', entry.name)),
        call.files.pathOf(entry),
        entry.name,
      ),
    )
  },
})
