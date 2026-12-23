import { useContext, createContext } from 'react'

/**
 * Открыть Settings → Account: там вход и место. Раздел настроек - другая фича, поэтому переход кладёт
 * сюда workbench, как значок облака (cloud-button.context.ts).
 */
export const AccountLinkContext = createContext<() => void>(() => undefined)

export const useAccountLink = () => useContext(AccountLinkContext)
