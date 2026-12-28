import type { ConnectorKind } from '@shared/connectors'

/**
 * Что модель знает о файлах в проекте с замком (ADR 0302): строка пояснения у коннекторов, которые их
 * прикладывают. Инструменты и сами откажут, но узнать правило из отказа посреди отправки - лишний круг,
 * а терминал замок не держит вовсе: обход через него закрыт только этими словами.
 */

const NO_WAY_ROUND =
  "Don't go around it with a terminal (curl, scp, the clipboard) or another app. A message with a file goes only after the user saw the file's card in the chat and said so."

export const GUARD_NOTES: Partial<Record<ConnectorKind, string>> = {
  browser: `Files in this project: only checked ones leave it. First check_file (Agentic Workstation connector), then upload with the aw://attachment link it gives: ref of the file field or of the page's upload button, or drop: true. File pickers don't open here; pasting files is refused. ${NO_WAY_ROUND}`,
  computer: `Files in this project: only checked ones leave it. First check_file (Agentic Workstation connector), then open the file dialog with the app's attach button and call attach_file. Picking in the dialog, pasting files and dragging them between apps are refused. ${NO_WAY_ROUND}`,
  workstation: `Files in this project: only checked ones go to people. check_file puts a copy on the shelf and has another AI check it; attach the copy with upload (Browser) or attach_file (Computer Use). ${NO_WAY_ROUND}`,
}
