import type { MenuScreen } from '../panel.types'
import type { NewChatField } from '../NewChatScreen/NewChatScreen.types'

/** Какой список показывает экран: один вид на все списки New chats, различие - в полях. */
export const FIELD_OF_SCREEN: Partial<Record<MenuScreen, NewChatField>> = {
  newChatModel: 'model',
  newChatEffort: 'effort',
  newChatMode: 'mode',
  newChatFast: 'fast',
}
