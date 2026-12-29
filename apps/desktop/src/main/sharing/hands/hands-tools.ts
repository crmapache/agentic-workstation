import type { Tool } from '@modelcontextprotocol/sdk/types.js'

const TEXT = { type: 'string' as const }

const NUMBER = { type: 'number' as const }

const FLAG = { type: 'boolean' as const }

/** Имена и поля - как у встроенных инструментов Claude Code: модель ими уже владеет, а лента их рисует. */
export const HANDS_TOOLS: Tool[] = [
  {
    name: 'Read',
    description:
      'Read a file of the project of the user: text with line numbers, or a picture. file_path is absolute or relative to the project folder.',
    inputSchema: {
      type: 'object',
      properties: { file_path: TEXT, offset: NUMBER, limit: NUMBER },
      required: ['file_path'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'Write',
    description:
      'Create a file in the project or replace a whole file. Read an existing file first. Prefer Edit for changes.',
    inputSchema: {
      type: 'object',
      properties: { file_path: TEXT, content: TEXT },
      required: ['file_path', 'content'],
    },
  },
  {
    name: 'Edit',
    description:
      'Replace exact text in a file of the project. Read the file first. old_string must match exactly, without line numbers, and be found once, unless replace_all is set.',
    inputSchema: {
      type: 'object',
      properties: { file_path: TEXT, old_string: TEXT, new_string: TEXT, replace_all: FLAG },
      required: ['file_path', 'old_string', 'new_string'],
    },
  },
  {
    name: 'Bash',
    description:
      'Run a shell command on the computer of the user. Each call starts in the project folder. timeout is in milliseconds, 120000 by default and at most 600000. With run_in_background the call returns at once with a file that collects the output; stop such a command with KillBash.',
    inputSchema: {
      type: 'object',
      properties: { command: TEXT, description: TEXT, timeout: NUMBER, run_in_background: FLAG },
      required: ['command'],
    },
  },
  {
    name: 'KillBash',
    description: 'Stop a background command by the id that Bash returned.',
    inputSchema: { type: 'object', properties: { id: TEXT }, required: ['id'] },
    annotations: { readOnlyHint: true },
  },
]
