import type { HostAgentStart } from '../host-desk'
import { TunnelMouth } from '../wire/tunnel'

/**
 * Порт к службе гостя на время этого процесса. Канал закрывается при любом сбое подготовки, и порт
 * уходит вместе с ним: ничего открытого без хозяина не остаётся.
 */
export const mouthTo = async (
  { channel, tunnel }: Pick<HostAgentStart, 'channel' | 'tunnel'>,
  target: 'hands' | 'gateway',
): Promise<TunnelMouth> => {
  const mouth = await TunnelMouth.open(() => tunnel(target))

  channel.whenClosed(() => mouth.close())

  return mouth
}
