import { icon } from '../draw/html.ts'
import type { ContentWords } from '../words/content.ts'
import { all } from './dom.ts'

/** Плеер звука и видео: свои кнопки, волна из самой записи, играет всегда одна запись. */
const clockOf = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/**
 * Высоты волны - из самой записи: читается один раз, когда плеер подошёл к экрану. Не прочлась -
 * остаётся ровная линия, играть это не мешает.
 */
const drawWave = async (wave: HTMLElement, src: string) => {
  const bars = [...wave.children] as HTMLElement[]
  const context = new AudioContext()
  try {
    const sound = await context.decodeAudioData(await (await fetch(src)).arrayBuffer())
    const data = sound.getChannelData(0)
    const size = Math.max(1, Math.floor(data.length / bars.length))
    const peaks = bars.map((_, i) => {
      let most = 0
      for (let at = i * size; at < (i + 1) * size; at += 16)
        most = Math.max(most, Math.abs(data[at] ?? 0))

      return most
    })
    const top = Math.max(...peaks) || 1
    bars.forEach((bar, i) =>
      bar.style.setProperty('--h', `${Math.round(12 + ((peaks[i] ?? 0) / top) * 88)}%`),
    )
  } catch {
    /* ровная линия */
  } finally {
    void context.close()
  }
}

export const player = (box: HTMLElement, words: ContentWords) => {
  const media = box.querySelector<HTMLMediaElement>('video, audio')
  const clock = box.querySelector<HTMLElement>('[data-time]')
  if (!media || !clock) return
  const range = box.querySelector<HTMLInputElement>('input[type=range]')
  const wave = box.querySelector<HTMLElement>('[data-wave]')
  const total = () => (Number.isFinite(media.duration) ? media.duration : 0)

  const paint = () => {
    const part = total() ? media.currentTime / total() : 0
    box.style.setProperty('--at', `${part * 100}%`)
    if (range && document.activeElement !== range) range.value = String(part * 1000)
    if (wave) {
      wave.setAttribute('aria-valuenow', String(Math.round(part * 100)))
      ;[...wave.children].forEach((bar, i, bars) =>
        bar.classList.toggle('is-past', (i + 0.5) / bars.length <= part),
      )
    }
    clock.textContent = clockOf(media.currentTime || (wave ? total() : 0))
  }
  const state = () => {
    box.classList.toggle('is-playing', !media.paused)
    for (const button of all(box, '[data-play]')) {
      const size = button.classList.contains('player-big')
        ? 26
        : button.classList.contains('sound-play')
          ? 20
          : 18
      button.innerHTML = icon(media.paused ? 'play' : 'pause', size)
      button.setAttribute('aria-label', media.paused ? words.play : words.pause)
    }
    if (media.paused) return
    const run = () => {
      paint()
      if (!media.paused) requestAnimationFrame(run)
    }
    run()
  }
  const toggle = () => {
    if (!media.paused) return media.pause()
    for (const one of all<HTMLMediaElement>(document, 'video, audio'))
      if (one !== media) one.pause()
    void media.play()
  }

  for (const button of all(box, '[data-play]')) button.onclick = toggle
  if (media.tagName === 'VIDEO') media.onclick = toggle
  for (const name of ['play', 'pause', 'ended']) media.addEventListener(name, state)
  for (const name of ['timeupdate', 'loadedmetadata', 'seeked']) media.addEventListener(name, paint)
  if (range) {
    range.oninput = () => {
      media.currentTime = (Number(range.value) / 1000) * total()
      paint()
    }
  }
  if (wave) seekable(wave, media, total, paint)
  const full = box.querySelector<HTMLElement>('[data-full]')
  if (full) {
    full.onclick = () =>
      void (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen())
  }
}

const seekable = (
  wave: HTMLElement,
  media: HTMLMediaElement,
  total: () => number,
  paint: () => void,
) => {
  const seek = (event: PointerEvent) => {
    const at = wave.getBoundingClientRect()
    media.currentTime = Math.max(0, Math.min(1, (event.clientX - at.left) / at.width)) * total()
    paint()
  }
  const release = () => {
    wave.onpointermove = null
  }
  wave.onpointerdown = (event) => {
    wave.setPointerCapture(event.pointerId)
    seek(event)
    wave.onpointermove = seek
  }
  wave.onpointerup = release
  wave.onpointercancel = release
  wave.onkeydown = (event) => {
    const step = { ArrowRight: 3, ArrowLeft: -3 }[event.key]
    if (!step) return
    event.preventDefault()
    media.currentTime = Math.max(0, Math.min(total(), media.currentTime + step))
    paint()
  }
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    near.disconnect()
    void drawWave(wave, media.currentSrc || media.src)
  })
  near.observe(wave)
}
