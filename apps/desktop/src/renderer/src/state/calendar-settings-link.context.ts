import { useContext, createContext } from 'react'

/** Открыть Settings сразу на разделе Calendar. */
export type OpenCalendarSettings = () => void

/**
 * Настройки IDE - своя фича, и календарь её не видит: пояса панели Time zones задают в Settings →
 * Calendar (ADR 0270), а дорогу туда кладёт сюда Workbench.
 */
export const OpenCalendarSettingsContext = createContext<OpenCalendarSettings | null>(null)

/** Действие «открыть настройки календаря»; null - окно без раскладки (витрина, тест). */
export const useOpenCalendarSettings = () => useContext(OpenCalendarSettingsContext)
