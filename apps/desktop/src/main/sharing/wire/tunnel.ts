import { connect, createServer } from 'node:net'
import type { Server, Socket, AddressInfo } from 'node:net'

import type { Channel } from './channels'

/** Байты сокета - в канал и обратно; конец одной стороны закрывает другую. */
const join = (socket: Socket, channel: Channel): void => {
  socket.setNoDelay(true)
  channel.listen({
    onData: (bytes) => void socket.write(bytes),
    onEnd: () => void socket.end(),
    onClose: () => void socket.destroy(),
  })
  socket.on('data', (bytes: Buffer) => channel.write(bytes))
  socket.on('end', () => channel.end())
  // Причину скажет close: ошибка сокета без слушателя уронила бы главный процесс.
  socket.on('error', () => undefined)
  socket.on('close', () => channel.close())
}

/**
 * Местный порт, за которым - адрес на компьютере другой стороны: процесс агента у хозяина ходит к
 * шлюзу коннекторов и исполнителю гостя как к соседям. Порт видит любая программа машины, поэтому
 * пускает не он, а ключ, который проверяет сама служба у гостя.
 */
export class TunnelMouth {
  private constructor(
    private readonly server: Server,
    private readonly sockets: Set<Socket>,
    readonly port: number,
  ) {}

  /** openChannel - канал к службе другой стороны; связи нет - null, и соединение рвётся. */
  static async open(openChannel: () => Channel | null): Promise<TunnelMouth> {
    const sockets = new Set<Socket>()
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      const channel = openChannel()

      if (!channel) return void socket.destroy()

      sockets.add(socket)
      socket.once('close', () => sockets.delete(socket))
      join(socket, channel)
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => {
        server.off('error', reject)
        resolve()
      })
    })
    server.on('error', (error) => console.warn('[sharing] порт туннеля', error))

    return new TunnelMouth(server, sockets, (server.address() as AddressInfo).port)
  }

  close(): void {
    this.server.close()
    for (const socket of this.sockets) socket.destroy()
  }
}

/** Другой конец: канал - к службе на этом компьютере. */
export const joinLocal = (channel: Channel, port: number): void =>
  join(connect({ host: '127.0.0.1', port, allowHalfOpen: true }), channel)
