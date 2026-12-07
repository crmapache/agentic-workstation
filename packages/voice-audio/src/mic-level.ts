import { openMicStream } from './mic-capture'

/** Проверка микрофона: остановить - поток и звук отпускаются. */
export type MicLevel = { stop: () => void }

/** Как часто отдавать уровень: чаще глаз не заметит, а настройки перерисовывались бы зря. */
const LEVEL_EVERY_MS = 60

/**
 * Громкость, при которой полоса полная: речь у микрофона даёт RMS около 0.1-0.3, полоса до
 * этой отметки ходит заметно и от обычного голоса.
 */
const FULL_RMS = 0.3

/** Доля полосы 0..1 по кадру звука: RMS к полной отметке. */
export const levelOf = (samples: Float32Array): number => {
  if (samples.length === 0) return 0

  let sum = 0

  for (const sample of samples) sum += sample * sample

  return Math.min(1, Math.sqrt(sum / samples.length) / FULL_RMS)
}

/**
 * Уровень выбранного входа - проверить в настройках, что звонок его услышит (урок callmate: «меня
 * не слышно» проверяют тут же). Открывает тот же вход, что и звонок: выбранный, а его нет -
 * системный. Отдаёт долю полосы 0..1.
 */
export const startMicLevel = async (
  deviceId: string | null,
  onLevel: (level: number) => void,
): Promise<MicLevel> => {
  const stream = await openMicStream(deviceId)
  const context = new AudioContext()
  const analyser = context.createAnalyser()
  const samples = new Float32Array(analyser.fftSize)

  void context.resume()
  context.createMediaStreamSource(stream).connect(analyser)

  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples)
    onLevel(levelOf(samples))
  }, LEVEL_EVERY_MS)

  return {
    stop: () => {
      clearInterval(timer)
      for (const track of stream.getTracks()) track.stop()
      void context.close()
    },
  }
}
