/**
 * Холст живёт без своего адреса (sandbox без allow-same-origin), и Chromium отвечает на localStorage и
 * cookie ошибкой: прототип падал бы на первой строке. Память даём на время показа, на диск не уходит
 * ничего: обновил холст - он снова с начала.
 */
const memoryStorage = (): Storage => {
  const kept = new Map<string, string>()

  return {
    get length() {
      return kept.size
    },
    getItem: (key) => kept.get(String(key)) ?? null,
    setItem: (key, value) => void kept.set(String(key), String(value)),
    removeItem: (key) => void kept.delete(String(key)),
    clear: () => kept.clear(),
    key: (index) => [...kept.keys()][index] ?? null,
  }
}

const isRefused = (read: () => unknown): boolean => {
  try {
    read()

    return false
  } catch {
    return true
  }
}

export const settleRealm = () => {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    if (isRefused(() => window[name]))
      Object.defineProperty(window, name, { value: memoryStorage(), configurable: true })
  }
  if (isRefused(() => document.cookie))
    Object.defineProperty(document, 'cookie', { get: () => '', set: () => undefined })
  // Сеть холсту закрывает CSP, а WebRTC она не видит: звонков в прототипе не бывает.
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection'])
    Reflect.deleteProperty(window, name)
}
