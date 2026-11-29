// Как Flux TTS читает текст (ADR 0141): синтез фразы одним ходом, как ответ звонка, и обратное
// распознавание Deepgram nova-3 - по нему видно, что синтез сказал вслух («плюс», «Тошка»).
// node probe.mjs <голос> <язык> "Фраза." ...   Ключ - DEEPGRAM_API_KEY в окружении.
const RATE = 24000
const [voice, language, ...phrases] = process.argv.slice(2)
const key = process.env.DEEPGRAM_API_KEY ?? ''

const synth = (text) =>
  new Promise((resolve, reject) => {
    const url = `wss://api.deepgram.com/v2/speak?model=${voice}&encoding=linear16&sample_rate=${RATE}`
    const socket = new WebSocket(url, ['token', key])
    const chunks = []

    socket.binaryType = 'arraybuffer'
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'Speak', text: `${text} ` }))
      socket.send(JSON.stringify({ type: 'Flush' }))
    }
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return void chunks.push(Buffer.from(event.data))
      // Конец звука хода - SpeechMetadata, а не Flushed (rules/voice.md).
      if (JSON.parse(event.data).type === 'SpeechMetadata') socket.close()
    }
    socket.onerror = () => reject(new Error('speak failed'))
    socket.onclose = () => resolve(Buffer.concat(chunks))
  })

const wav = (pcm) => {
  const head = Buffer.alloc(44)

  head.write('RIFF', 0)
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.length, 40)

  return Buffer.concat([head, pcm])
}

const heard = async (audio) => {
  const response = await fetch(
    `https://api.deepgram.com/v1/listen?model=nova-3&language=${language}&punctuate=true`,
    {
      method: 'POST',
      headers: { Authorization: `Token ${key}`, 'Content-Type': 'audio/wav' },
      body: audio,
    },
  )
  const body = await response.json()

  return body.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? `(${response.status})`
}

for (const phrase of phrases)
  console.log(`${phrase}\n  => ${await heard(wav(await synth(phrase)))}`)
