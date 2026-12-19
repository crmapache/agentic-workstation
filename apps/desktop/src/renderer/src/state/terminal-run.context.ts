import { useContext, createContext } from 'react'

/**
 * Набрать команду в новой вкладке терминала активного проекта, открыть терминал и поставить в него
 * клавиатуру: человек видит, что идёт, и отвечает сам, если команда спросит (пароль, «да/нет»).
 * Так плашка сбоя обновления CLI отдаёт установщик человеку (ADR 0251).
 */
export type RunInTerminal = (command: string) => Promise<void>

/**
 * Терминал - своя фича, и фичи друг друга не видят: действие кладёт сюда Workbench, а берёт
 * любая фича через useRunInTerminal.
 */
export const RunInTerminalContext = createContext<RunInTerminal | null>(null)

/** Действие «набрать в терминале»; null - окно без раскладки (витрина, тест). */
export const useRunInTerminal = () => useContext(RunInTerminalContext)
