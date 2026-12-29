import type { PermissionMode } from '@shared/conversation'

import type { GuestHarness } from '../harness/guest-harness'
import type { GuestHooks } from '../harness/guest-hooks'
import { loginShellEnv } from '../../process/shell-env'
import type { GatewayServer } from '../../connectors/gateway/gateway'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import type { GatePlace } from './hands-gate'
import type { HandsOptions } from './hands-server'
import { Hands, outputDirOf, HANDS_SERVER } from './hands-server'

export type HandsRequest = {
  conversationId: string
  projectPath: string
  mode: () => PermissionMode
  harness: GuestHarness
  ask?: GatePlace['ask']
  hooks?: GuestHooks
  onEdit?: HandsOptions['onEdit']
}

/**
 * Руки разговоров на чужих аккаунтах (ADR 0309): шлюз находит их по разговору, чей ключ пришёл с
 * вызовом. Разговору на своём аккаунте шлюз отвечает «такого сервера нет».
 */
export class HandsDesk {
  private readonly hands = new Map<string, Hands>()

  /**
   * gateway - ключ шлюза с сервером рук и коннекторами проекта; ставит запуск службы общих
   * аккаунтов.
   */
  constructor(
    readonly dataDir: string,
    private readonly gateway: (projectPath: string, own: readonly string[]) => GatewayLaunch | null,
  ) {}

  /** Руки нового процесса разговора и ключ шлюза к ним. release - процесс кончился. */
  async take(
    request: HandsRequest,
  ): Promise<{ hands: Hands; launch: GatewayLaunch; release: () => void }> {
    const { conversationId, projectPath } = request

    // Прежний процесс этого разговора гаснет вместе со своими командами.
    await this.drop(conversationId)

    const launch = this.gateway(projectPath, [HANDS_SERVER])

    if (!launch) throw new Error('The connector gateway of the app is not running.')

    const hands = new Hands({
      projectPath,
      mode: request.mode,
      harness: request.harness,
      ...(request.ask && { ask: request.ask }),
      ...(request.hooks && { hooks: request.hooks }),
      ...(request.onEdit && { onEdit: request.onEdit }),
      env: loginShellEnv,
      outputDir: outputDirOf(this.dataDir, conversationId),
    })

    this.hands.set(conversationId, hands)

    return {
      hands,
      launch,
      release: () => {
        launch.release()
        if (this.hands.get(conversationId) === hands) void this.drop(conversationId)
      },
    }
  }

  serverOf(conversationId: string | null): GatewayServer | null {
    return conversationId === null ? null : (this.hands.get(conversationId)?.server ?? null)
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.hands.keys()].map((id) => this.drop(id)))
  }

  private async drop(conversationId: string): Promise<void> {
    const hands = this.hands.get(conversationId)

    this.hands.delete(conversationId)
    await hands?.dispose()
  }
}
