import type { ReactNode } from 'react'
import { useContext, createContext } from 'react'

/**
 * Значок облака с окном аккаунта - один на доски трекера и хранилище секретов: оба вида ставят
 * его в свою шапку. Фичи друг друга не видят - значок кладёт сюда workbench готовым элементом,
 * как ленту разговора (conversation-log.context.ts).
 */
export const CloudButtonContext = createContext<ReactNode>(null)

/** Значок облака; null - окно без раскладки (витрина, тест). */
export const useCloudButton = () => useContext(CloudButtonContext)
