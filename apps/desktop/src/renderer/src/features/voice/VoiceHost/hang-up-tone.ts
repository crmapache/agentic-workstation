import { HANG_UP_STEP_S, HANG_UP_LIFE_MS, HANG_UP_TONES_HZ } from './VoiceHost.constants'

/**
 * Сыграть сигнал конца звонка своим звуком, а не плеером звонка: тот закрывается вместе со
 * звонком и оборвал бы сигнал на полуслове. Звук сам закрывается, когда отзвучал.
 */
export const playHangUpTone = (): void => {
  const context = new AudioContext()
  const start = context.currentTime

  HANG_UP_TONES_HZ.forEach((frequency, index) => {
    const oscillator = context.createOscillator()
    const volume = context.createGain()
    const at = start + index * HANG_UP_STEP_S

    oscillator.frequency.value = frequency
    volume.gain.setValueAtTime(0, at)
    volume.gain.linearRampToValueAtTime(0.06, at + 0.02)
    volume.gain.linearRampToValueAtTime(0, at + 0.14)
    oscillator.connect(volume)
    volume.connect(context.destination)
    oscillator.start(at)
    oscillator.stop(at + HANG_UP_STEP_S)
  })

  window.setTimeout(() => void context.close(), HANG_UP_LIFE_MS)
}
