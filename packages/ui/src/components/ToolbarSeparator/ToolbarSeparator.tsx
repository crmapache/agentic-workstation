import styles from './ToolbarSeparator.module.scss'

/**
 * Черта между группами контролов в ряду: кнопка панели и листание периода в шапке календаря,
 * масштаб и действия вида файла, счётчик и стрелки поиска. Ростом с ряд без полей сверху и снизу:
 * отделяет группы, но не режет ряд на ячейки. Знак для глаза, скринридеру нечего читать.
 */
export const ToolbarSeparator = () => <span aria-hidden className={styles.toolbarSeparator} />
