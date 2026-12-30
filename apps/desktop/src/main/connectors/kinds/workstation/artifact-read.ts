import { numberArg, ArgumentError } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { idArg, ID_ARG } from './artifact-args'
import { timeOf } from './workstation-args'

/** Прочитать артефакт для правки: страница приходит файлом, холст (ADR 0315) - папкой с исходниками. */
export const ARTIFACT_READ: NativeTool<WorkstationPorts> = {
  name: 'artifact_read',
  description:
    'Read an artifact to refer to it or to change it. A page of blocks comes as a JSON file: edit that file and give it to artifact_save with the same id; pictures already on the page stay as asset:... addresses, leave them as they are. A canvas comes as a folder, with its source next to it when it was built: edit the files and call canvas_save with the same id and the base from here. Lists the kept versions too.',
  access: 'read',
  inputSchema: {
    type: 'object',
    properties: {
      id: ID_ARG,
      version: {
        type: 'number',
        description:
          'Number of an earlier version, when the user asks for how it was before. Default: the current one.',
      },
    },
    required: ['id'],
  },
  run: async (args, ports) => {
    const id = idArg(args, ports)
    const versions = ports.artifacts().versions(id)
    // 0 - версию не назвали: номера идут с первого.
    const number = numberArg(args, 'version', { min: 0, max: 100_000, fallback: 0 })
    const asked = versions.find((version) => version.number === number)
    if (number > 0 && !asked) {
      throw new ArgumentError(
        `There is no version ${number}. Kept versions: ${versions.map((version) => version.number).join(', ')}.`,
      )
    }
    // До чтения: пока файлы копируются, другой чат может сохранить своё, и основа правки стала бы чужой.
    const current = versions.find((version) => version.isShown)?.id
    const read = await ports.artifacts().read(id, asked?.id ?? current ?? null)
    if (!read) {
      throw new ArgumentError(
        'The page is still on another computer of the user: it comes when that computer is online. Try again later.',
      )
    }
    const card = ports.artifacts().card(id)

    return {
      id,
      title: card?.title ?? '',
      access: card?.access ?? 'private',
      ...(card?.link && { public_link: card.link }),
      changed: timeOf(card?.changedAt ?? 0),
      open_comments: card?.comments ?? 0,
      ...(read.kind === 'canvas'
        ? {
            canvas: true,
            folder: read.folder,
            ...(read.source && { source: read.source }),
            // Основа правки - всегда показанная версия, даже когда читают прежнюю.
            base: current ?? read.version,
          }
        : { file: read.file, pictures: read.pictures }),
      versions: versions.slice(0, 30).map(({ number: at, at: time, note, isShown }) => ({
        version: at,
        saved: timeOf(time),
        ...(note && { note }),
        ...(isShown && { current: true }),
      })),
    }
  },
}
