// Когда Flux закрывает ход и рвёт ли фразу на паузе посреди мысли (ADR 0187).
// Фраза синтезируется Flux TTS целиком (интонация незаконченной мысли сохраняется), в тишину между
// словами ближе к середине вставляется пауза, звук идёт в /v2/listen кадрами по 80 мс, как
// микрофон звонка. Для каждого порога eot_threshold печатает:
//   - начало речи -> StartOfTurn и -> первое слово (как быстро звонок может замолчать);
//   - конец речи -> EndOfTurn и -> последнее новое слово (когда реплика уходит агенту);
//   - сколько ходов вышло из одной фразы (больше одного - Flux разорвал её на паузе).
// node probe.mjs <голос> <подсказки> <пороги через запятую> <паузы мс через запятую> "Фраза." ...
// Ключ - DEEPGRAM_API_KEY. Тексты фраз в отчёт не идут - только числа.
const TTS_RATE = 24000
const MIC_RATE = 16000
const FRAME_MS = 80
const FRAME_BYTES = (MIC_RATE * 2 * FRAME_MS) / 1000
const TAIL_MS = 4000
const EOT_TIMEOUT_MS = Number(process.env.EOT_TIMEOUT_MS ?? 2000)
const [voice, hints, thresholdsArg, pausesArg, ...phrases] = process.argv.slice(2)
const key = process.env.DEEPGRAM_API_KEY ?? ''
const thresholds = thresholdsArg.split(',').map(Number)
const pauses = pausesArg.split(',').map(Number)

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

/** 24 кГц в 16 кГц - как в живой проверке звонка. */
const toMicRate = (pcm) => {
  const input = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 2))
  const output = new Int16Array(Math.floor((input.length * 2) / 3))

  for (let index = 0; index < output.length; index += 1) {
    const at = (index * 3) / 2
    const left = input[Math.floor(at)] ?? 0
    const right = input[Math.min(input.length - 1, Math.ceil(at))] ?? 0

    output[index] = Math.round((left + right) / 2)
  }

  return new Int16Array(output.buffer)
}

/** Громкость кусков по 20 мс. */
const levels = (samples) => {
  const step = (MIC_RATE * 20) / 1000
  const out = []

  for (let at = 0; at < samples.length; at += step) {
    let sum = 0
    const end = Math.min(samples.length, at + step)

    for (let index = at; index < end; index += 1) sum += samples[index] * samples[index]

    out.push(Math.sqrt(sum / Math.max(1, end - at)))
  }

  return out
}

/** Где речь начинается и кончается (мс) и тихое место между словами ближе к середине. */
const shape = (samples) => {
  const rms = levels(samples)
  const loud = Math.max(...rms) * 0.08
  const first = rms.findIndex((value) => value > loud)
  const last = rms.length - 1 - [...rms].reverse().findIndex((value) => value > loud)
  let gap = null

  // Тишина не короче 60 мс внутри речи, ближе всего к середине.
  for (let index = first + 1; index < last - 3; index += 1) {
    if (rms.slice(index, index + 3).every((value) => value < loud)) {
      const middle = (first + last) / 2

      if (gap === null || Math.abs(index - middle) < Math.abs(gap - middle)) gap = index
    }
  }

  return {
    startMs: first * 20,
    endMs: (last + 1) * 20,
    gapMs: gap === null ? null : (gap + 1) * 20,
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const withPause = (samples, atMs, pauseMs) => {
  if (!pauseMs || atMs === null) return samples

  const at = (atMs * MIC_RATE) / 1000
  const silence = new Int16Array((pauseMs * MIC_RATE) / 1000)
  const out = new Int16Array(samples.length + silence.length)

  out.set(samples.subarray(0, at), 0)
  out.set(silence, at)
  out.set(samples.subarray(at), at + silence.length)

  return out
}

const words = (text) => (text ?? '').trim().split(/\s+/).filter(Boolean).length

/** Один прогон: события хода со временем от начала звука. */
const listen = (samples, threshold) =>
  new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      model: 'flux-general-multi',
      encoding: 'linear16',
      sample_rate: String(MIC_RATE),
      eot_threshold: String(threshold),
      eot_timeout_ms: String(EOT_TIMEOUT_MS),
    })

    for (const hint of hints.split(',')) params.append('language_hint', hint)

    const socket = new WebSocket(`wss://api.deepgram.com/v2/listen?${params}`, ['token', key])
    const pcm = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)
    const events = []
    let started = 0

    socket.onopen = async () => {
      started = performance.now()

      for (let at = 0; at < pcm.length; at += FRAME_BYTES) {
        socket.send(pcm.subarray(at, at + FRAME_BYTES))
        await sleep(FRAME_MS)
      }

      for (let index = 0; index < TAIL_MS / FRAME_MS; index += 1) {
        socket.send(Buffer.alloc(FRAME_BYTES))
        await sleep(FRAME_MS)
      }

      socket.close()
    }
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data))

      if (message.type === 'TurnInfo') {
        events.push({
          at: performance.now() - started,
          event: message.event,
          words: words(message.transcript),
        })
      }
    }
    socket.onerror = () => reject(new Error('listen failed'))
    socket.onclose = () => resolve(events)
  })

const round = (value) => (value === null || value === undefined ? '-' : String(Math.round(value)))

const report = (events, { startMs, endMs }, pauseMs) => {
  const start = events.find((event) => event.event === 'StartOfTurn')
  const firstWord = events.find((event) => event.words > 0)
  const ends = events.filter((event) => event.event === 'EndOfTurn')
  const lastEnd = ends.at(-1)
  let lastWordAt = null
  let seen = 0

  // Последнее новое слово: ход дописался до конца фразы.
  for (const event of events) {
    if (event.words > seen) lastWordAt = event.at
    seen = event.event === 'EndOfTurn' ? 0 : Math.max(seen, event.words)
  }

  const speechEnd = endMs + pauseMs

  return {
    toStart: start ? start.at - startMs : null,
    toWord: firstWord ? firstWord.at - startMs : null,
    toEnd: lastEnd ? lastEnd.at - speechEnd : null,
    toLastWord: lastWordAt === null ? null : lastWordAt - speechEnd,
    turns: ends.length,
  }
}

for (const phrase of phrases) {
  const samples = toMicRate(await synth(phrase))
  const form = shape(samples)

  for (const pauseMs of pauses) {
    const audio = withPause(samples, form.gapMs, pauseMs)
    const runs = await Promise.all(thresholds.map((threshold) => listen(audio, threshold)))

    for (const [index, events] of runs.entries()) {
      const r = report(events, form, pauseMs)

      console.log(
        [
          `phrase=${phrases.indexOf(phrase) + 1}`,
          `pause=${pauseMs}`,
          `eot=${thresholds[index]}`,
          `start=${round(r.toStart)}`,
          `word=${round(r.toWord)}`,
          `end=${round(r.toEnd)}`,
          `lastWord=${round(r.toLastWord)}`,
          `turns=${r.turns}`,
        ].join(' '),
      )
    }
  }
}
