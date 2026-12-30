import { artifactLink } from '@shared/artifact-link'

import { numberArg, stringArg, ToolOutput, ArgumentError, stringListArg } from '../native-tools'
import type { NativeTool } from '../native-tools'
import { BadFiles } from '../../../artifacts/artifact-import'
import { NoElement, CANVAS_WIDTHS } from '../../../artifacts/canvas-visit'
import type { LabReport } from '../../../artifacts/canvas-visit'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { idArg, projectFor, providerOf } from './artifact-args'
import { PROJECT_ARG } from './workstation-args'

/** Ширина снимка: уже телефона и шире большого монитора прототипов не бывает. */
const WIDTH = { least: 280, most: 2400 }
const SHOTS_MAX = 3
const CLICKS_MAX = 8

const textArg = (args: Record<string, unknown>, key: string): string | null => {
  const value = stringArg(args, key, false)

  return value?.trim() ? value : null
}

const widthsOf = (args: Record<string, unknown>): number[] => {
  const given = args['widths']
  if (given === undefined || given === null) return [CANVAS_WIDTHS.desktop]
  const isFine =
    Array.isArray(given) &&
    given.length > 0 &&
    given.length <= SHOTS_MAX &&
    given.every((one) => Number.isInteger(one) && one >= WIDTH.least && one <= WIDTH.most)
  if (!isFine) {
    throw new ArgumentError(
      `"widths" is one to ${SHOTS_MAX} whole numbers from ${WIDTH.least} to ${WIDTH.most}`,
    )
  }

  return given as number[]
}

/** Слова прототипа (ошибки, подписи) - данные страницы: на них отвечают правкой файлов. */
const reportView = ({ problems, notes, pages }: LabReport) => ({
  ...(problems.length > 0 && { fix_before_saving: problems }),
  ...(notes.length > 0 && { look_at: notes }),
  pages: pages.map(({ width, height }) => `${width} px wide: ${height} px high`),
})

const listed = (lines: readonly string[]) => lines.map((line) => `- ${line}`).join('\n')

/** Отказ папки или нажатия - словами для агента, а не «сбой инструмента». */
const explained = async <Value>(work: Promise<Value>): Promise<Value> => {
  try {
    return await work
  } catch (error) {
    if (error instanceof BadFiles) throw new ArgumentError(listed(error.problems))
    if (error instanceof NoElement) throw new ArgumentError(error.message)

    throw error
  }
}

const FOLDER_ARG = {
  type: 'string',
  description:
    'Full path of the folder with the page: index.html and every file it loads, by relative paths. Keep it outside the project.',
}

/**
 * Холсты для агентов (ADR 0315): прототип экрана обычной веб-страницей вместо сервера на localhost. Агент
 * сначала смотрит на черновик сам, потом сохраняет - человек видит карточку, а не адрес.
 */
export const CANVAS_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'canvas_check',
    description: [
      'Look at a draft of a canvas before the user does: opens the folder in a hidden window and returns a picture, script errors, missing files and what sticks out of the page at 390, 820 and 1440 px.',
      'Saves nothing and shows nothing to the user, so call it as often as you need. Use it instead of a local server and a browser.',
      'To see a menu or a dialog open, name what to click.',
    ].join(' '),
    // Не чтение, хоть ничего и не меняет: внутри выполняется скрипт, который написала модель.
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        folder: FOLDER_ARG,
        widths: {
          type: 'array',
          items: { type: 'number' },
          description:
            'Widths to take pictures at, up to three. Default [1440]. For a phone screen give [390].',
        },
        hash: {
          type: 'string',
          description: 'What goes after # in the address, like "variant-b".',
        },
        click: {
          type: 'array',
          items: { type: 'string' },
          description: 'CSS selectors to click one after another before the picture.',
        },
        hover: { type: 'string', description: 'CSS selector to leave the mouse on.' },
        from: {
          type: 'number',
          description: 'A long page: the pixel to start the picture from. Default 0.',
        },
      },
      required: ['folder'],
    },
    run: async (args, ports) => {
      const clicks = args['click'] === undefined ? [] : stringListArg(args, 'click')
      if (clicks.length > CLICKS_MAX) throw new ArgumentError(`"click" takes up to ${CLICKS_MAX}`)
      const report = await explained(
        ports.artifacts().checkCanvas({
          folder: stringArg(args, 'folder', true),
          shots: widthsOf(args),
          hash: textArg(args, 'hash')?.replace(/^#/, '') ?? '',
          clicks,
          hover: textArg(args, 'hover'),
          from: numberArg(args, 'from', { min: 0, max: 200_000, fallback: 0 }),
        }),
      )
      const pictures = report.shots.map(
        ({ width, from, height }) => `${width} px wide, from ${from} to ${from + height}`,
      )

      return new ToolOutput({
        content: [
          { type: 'text', text: JSON.stringify({ ...reportView(report), pictures }, null, 2) },
          ...report.shots.map(({ jpeg }) => ({
            type: 'image' as const,
            data: jpeg.toString('base64'),
            mimeType: 'image/jpeg',
          })),
        ],
      })
    },
  },
  {
    name: 'canvas_save',
    description: [
      'Show the user a prototype: how a screen, a component or its variants will look. Saves the folder as a canvas - an artifact that opens in the IDE and in the browser and keeps its versions. Use it instead of a local server, a file on disk or a link to localhost.',
      'Read the canvas skill or artifact_guide with canvas: true before the first one, and look at the draft with canvas_check.',
      'A page with script errors, missing files or addresses in the network is not saved: the answer lists what to fix.',
      'To change a canvas give its id and base, do not make a second one.',
      'The user sees a card in the chat by itself: do not repeat its content.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        folder: FOLDER_ARG,
        title: {
          type: 'string',
          description: 'What the user sees on the card, up to 140 characters. A new one needs it.',
        },
        source: {
          type: 'string',
          description:
            'Full path of the folder with the sources, if the page was built (TSX, SCSS, the config of the build). It is kept with the version, so any chat can change the canvas later.',
        },
        id: { type: 'string', description: 'The canvas to change. Leave out for a new one.' },
        base: {
          type: 'string',
          description:
            'With id: the version you changed, as "base" in artifact_read or "version" in your last canvas_save.',
        },
        note: {
          type: 'string',
          description:
            'What changed, in a few words the user will recognize: shown in the list of versions.',
        },
        project: PROJECT_ARG,
      },
      required: ['folder'],
    },
    run: async (args, ports, call) => {
      const id = args['id'] === undefined || args['id'] === null ? null : idArg(args, ports)
      const saved = await explained(
        ports.artifacts().saveCanvas({
          id,
          folder: stringArg(args, 'folder', true),
          source: textArg(args, 'source'),
          title: textArg(args, 'title'),
          base: textArg(args, 'base'),
          note: textArg(args, 'note') ?? '',
          author: await providerOf(ports, call),
          project: id === null ? projectFor(args, call, ports) : null,
        }),
      )
      if (!saved.ok) {
        throw new ArgumentError(
          `Nothing was saved. Fix this and call canvas_save again:\n${listed(saved.problems)}`,
        )
      }
      const card = ports.artifacts().card(saved.id)
      const number = ports
        .artifacts()
        .versions(saved.id)
        .find((version) => version.id === saved.version)?.number

      return {
        id: saved.id,
        link: artifactLink(saved.id),
        title: card?.title ?? '',
        saved: true,
        version: saved.version,
        version_number: number ?? 1,
        ...(saved.isSame && {
          unchanged: 'The same files as the current version: no new one was made.',
        }),
        ...(saved.lostSource && {
          source_missing:
            'The previous version had its sources, this one has none: the next change would have to be made in the build. Call canvas_save once more with "source".',
        }),
        ...(saved.report && saved.report.notes.length > 0 && { look_at: saved.report.notes }),
      }
    },
  },
]
