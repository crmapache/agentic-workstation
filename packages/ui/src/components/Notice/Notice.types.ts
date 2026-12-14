import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * Тон плашки: neutral - сообщение без оценки (очередь остановлена рукой, накладка просмотрена);
 * accent - ждёт человека (вопрос прогона); info - справка; success - получилось; warning - стоит
 * взглянуть (лимит, файл поменялся на диске); danger - поломка.
 */
export type NoticeTone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger'

/**
 * Роль для скринридера: status - сообщение, о котором скажут, когда оно появится; alert - поломка,
 * о которой надо сказать сразу (ошибка ленты, поиска, записи файла); note - пояснение к соседнему
 * (урезанный вопрос); none - без роли, часть страницы (накладка в карточке, предупреждение окна).
 */
export type NoticeRole = 'status' | 'alert' | 'note' | 'none'

/** Крестик - с подписью: у кнопки без текста других имён нет. */
type NoticeClose =
  { onClose: () => void; closeLabel: string } | { onClose?: undefined; closeLabel?: undefined }

export type NoticeProps = NoticeClose & {
  tone?: NoticeTone | undefined
  /** Значок цвета тона у первой строки; без него текст встаёт к левому полю. */
  icon?: LucideIcon | undefined
  /** Первое слово строки обычным регистром, полужирным: Failed, Limit. Не колонка капсом. */
  label?: string | undefined
  /** Текст сообщения - цветом тона. */
  children: ReactNode
  /** Строка под текстом тише его: слова CLI, источник и время. */
  detail?: ReactNode
  /**
   * Действия - Button variant="tinted" size="sm": в тоне плашки, а не серым пятном. Рядом с
   * текстом, тесно - строкой ниже.
   */
  actions?: ReactNode
  /** Действия всегда строкой под текстом (кнопок несколько, текст длинный). */
  actionsBelow?: boolean | undefined
  /** По умолчанию status. */
  role?: NoticeRole | undefined
}
