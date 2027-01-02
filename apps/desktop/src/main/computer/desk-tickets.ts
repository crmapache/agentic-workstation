import type { ComputerError } from './computer-error'

/**
 * Билеты вызовов стола: идущего, ждущего паузы или ответа и стоящих в очереди. Оборвать можно
 * любой, и сразу (ComputerDesk).
 */
export class DeskTickets {
  private readonly open = new Map<AbortController, string>()

  /** Билет вызову разговора; кончился вызов - take обратно. */
  give(key: string): AbortController {
    const ticket = new AbortController()

    this.open.set(ticket, key)

    return ticket
  }

  take(ticket: AbortController): void {
    this.open.delete(ticket)
  }

  /** Есть ли у разговора вызовы: идущие, ждущие и в очереди. */
  has(key: string): boolean {
    return [...this.open.values()].includes(key)
  }

  /** Оборвать билеты разговора (null - всех) с причиной. */
  cut(key: string | null, reason: ComputerError): void {
    for (const [ticket, owner] of this.open) {
      if (key === null || owner === key) ticket.abort(reason)
    }
  }
}
