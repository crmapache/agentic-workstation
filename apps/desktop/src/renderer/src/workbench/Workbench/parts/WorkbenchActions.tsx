import type { ReactNode } from 'react'

import { useOpenFile } from '../../actions/open-file'
import { useRunInTerminal } from '../../actions/terminal-dock'
import { OpenFileContext } from '../../../state/open-file.context'
import { RunInTerminalContext } from '../../../state/terminal-run.context'

/**
 * Действия раскладки, которые нужны фичам, не видящим друг друга: открыть файл (дерево и
 * редактор) и набрать команду в терминале. Workbench кладёт их в контексты над всеми зонами.
 */
export const WorkbenchActions = ({ children }: { children: ReactNode }) => {
  const openFile = useOpenFile()
  const runInTerminal = useRunInTerminal()

  return (
    <OpenFileContext value={openFile}>
      <RunInTerminalContext value={runInTerminal}>{children}</RunInTerminalContext>
    </OpenFileContext>
  )
}
