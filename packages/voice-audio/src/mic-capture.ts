import workletUrl from './mic-worklet.ts?worker&url'

/** Микрофон звонка в окне: остановить или заглушить, не кладя трубку. */
export type MicCapture = { stop: () => void; setMuted: (muted: boolean) => void }

export type MicCaptureOptions = {
  /** Какой вход открыть; null или нет - системный. */
  deviceId?: string | null | undefined
  /** Вход пропал посреди звонка (гарнитуру выдернули): поток кончился сам. */
  onEnded?: (() => void) | undefined
}

/**
 * Обработка звука в Chromium. Эхоподавление - включено (агент говорит из тех же динамиков),
 * шумоподавление - выключено: Deepgram советует проверять без него, иначе теряются тихие и
 * короткие слова (spec, «Защита от ложных срабатываний»).
 */
const AUDIO: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: false,
  autoGainControl: true,
  channelCount: 1,
}

/**
 * Ошибки, при которых выбранного входа просто нет или он занят: пропал между списком и
 * открытием, протух id, устройство не открылось. Отказ в доступе сюда не входит - его системный
 * вход не исправит.
 */
const MISSING_DEVICE = new Set(['OverconstrainedError', 'NotFoundError', 'NotReadableError'])

const isMissingDevice = (error: unknown): boolean =>
  error instanceof Error && MISSING_DEVICE.has(error.name)

/**
 * Поток выбранного входа, а не открылся - системного (урок callmate): звонок без микрофона хуже,
 * чем звонок не с тем микрофоном.
 */
export const openMicStream = async (deviceId: string | null): Promise<MediaStream> => {
  if (!deviceId) return navigator.mediaDevices.getUserMedia({ audio: AUDIO })

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { ...AUDIO, deviceId: { exact: deviceId } },
    })
  } catch (error) {
    if (!isMissingDevice(error)) throw error

    console.warn('Voice: the chosen microphone did not open, the system one is used', error)

    return navigator.mediaDevices.getUserMedia({ audio: AUDIO })
  }
}

/**
 * Микрофон в кадры PCM16 16 кГц по 80 мс. Заглушённый микрофон шлёт тишину: Flux держит
 * соединение, а минуты считает за всю длину звонка всё равно.
 */
export const startMicCapture = async (
  onFrame: (pcm: Uint8Array) => void,
  options: MicCaptureOptions = {},
): Promise<MicCapture> => {
  const stream = await openMicStream(options.deviceId ?? null)
  const context = new AudioContext()
  let isStopped = false

  // Safari заводит контекст спящим, если его создали не прямо в нажатии: пока идёт захват
  // микрофона, разбудить его можно.
  void context.resume()
  await context.audioWorklet.addModule(workletUrl)

  const source = context.createMediaStreamSource(stream)
  const frames = new AudioWorkletNode(context, 'mic-frames')
  // Ворклет считает, только если граф доходит до выхода: выход - беззвучный.
  const silent = context.createGain()
  let muted = false

  silent.gain.value = 0
  frames.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
    const pcm = new Uint8Array(event.data)

    onFrame(muted ? new Uint8Array(pcm.byteLength) : pcm)
  }
  source.connect(frames)
  frames.connect(silent)
  silent.connect(context.destination)

  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => {
      if (!isStopped) options.onEnded?.()
    })
  }

  return {
    stop: () => {
      isStopped = true
      frames.port.onmessage = null
      for (const track of stream.getTracks()) track.stop()
      void context.close()
    },
    setMuted: (next) => {
      muted = next
    },
  }
}
