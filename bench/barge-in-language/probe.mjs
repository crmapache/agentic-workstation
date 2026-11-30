// Что слышит Flux STT звонка, когда человек перебивает не на языке звонка (ADR 0151).
// Фраза синтезируется Flux TTS, переводится в 16 кГц и идёт в /v2/listen кадрами по 80 мс, как
// микрофон звонка, с теми же подсказками языка. Печатается каждый ход: событие, текст, языки и
// средняя уверенность слов.
// node probe.mjs <голос> <подсказки через запятую> "Фраза." ...   Ключ - DEEPGRAM_API_KEY.
const TTS_RATE = 24000
const MIC_RATE = 16000
const FRAME_MS = 80
const [voice, hints, ...phrases] = process.argv.slice(2)
const key = process.env.DEEPGRAM_API_KEY ?? ''

const synth = (text) =>
  new Promise((resolve, reject) => {
    const url = `wss://api.deepgram.com/v2/speak?model=${voice}&encoding=linear16&sample_rate=${TTS_RATE}`
    const socket = new WebSocket(url, ['token', key])
    const chunks = []

    socket.binaryType = 'arraybuffer'
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'Speak', text: `${text} ` }))
      socket.send(JSON.stringify({ type: 'Flush' }))
    }
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return void chunks.push(Buffer.from(event.data))
      if (JSON.parse(event.data).type === 'SpeechMetadata') socket.close()
    }
    socket.onerror = () => reject(new Error('speak failed'))
    socket.onclose = () => resolve(Buffer.concat(chunks))
  })

/** 24 кГц в 16 кГц - как в живой проверке звонка (voice-live.e2e.test.ts). */
const toMicRate = (pcm) => {
  const input = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 2))
  const output = new Int16Array(Math.floor((input.length * 2) / 3))

  for (let index = 0; index < output.length; index += 1) {
    const at = (index * 3) / 2
    const left = input[Math.floor(at)] ?? 0
    const right = input[Math.min(input.length - 1, Math.ceil(at))] ?? 0

    output[index] = Math.round((left + right) / 2)
  }

  return Buffer.from(output.buffer)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const listen = (pcm) =>
  new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      model: 'flux-general-multi',
      encoding: 'linear16',
      sample_rate: String(MIC_RATE),
      eot_timeout_ms: '3000',
    })

    for (const hint of hints.split(',')) params.append('language_hint', hint)

    const socket = new WebSocket(`wss://api.deepgram.com/v2/listen?${params}`, ['token', key])
    const turns = []
    const frame = (MIC_RATE * 2 * FRAME_MS) / 1000
    const silence = Buffer.alloc(frame)

    socket.onopen = async () => {
      for (let at = 0; at < pcm.length; at += frame) {
        socket.send(pcm.subarray(at, at + frame))
        await sleep(FRAME_MS)
      }

      // Тишина после фразы: Flux закрывает ход по паузе.
      for (let index = 0; index < 50; index += 1) {
        socket.send(silence)
        await sleep(FRAME_MS)
      }

      socket.close()
    }
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data))

      if (message.type !== 'TurnInfo') return

      const words = message.words ?? []
      const confidence =
        words.length === 0
          ? 0
          : words.reduce((sum, word) => sum + word.confidence, 0) / words.length

      turns.push(
        `  ${message.event.padEnd(14)} ${JSON.stringify(message.transcript)} ` +
          `${JSON.stringify(message.languages ?? [])} ${confidence.toFixed(2)}`,
      )
    }
    socket.onerror = () => reject(new Error('listen failed'))
    socket.onclose = () => resolve(turns)
  })

for (const phrase of phrases) {
  const turns = await listen(toMicRate(await synth(phrase)))

  console.log(`${phrase} (hints ${hints})\n${turns.join('\n')}`)
}
