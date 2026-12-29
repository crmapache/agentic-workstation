/** Хозяин не на связи: его IDE закрыта, компьютер спит или ключ больше не пускает. */
export class SharedAwayError extends Error {
  constructor() {
    super('The computer that shares this account is not online.')
  }
}
