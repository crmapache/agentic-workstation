import { hash, createHash, createHmac } from 'node:crypto'

/**
 * Хранилище файлов вне сервера: положить, взять, удалить. В бою - бакет Backblaze по протоколу S3,
 * в проверках - память.
 */
export type Bucket = {
  put: (path: string, bytes: Buffer) => Promise<void>
  /** null - такого файла нет. */
  get: (path: string) => Promise<Buffer | null>
  /** Нет такого - не ошибка: удаление повторяют после сбоя. */
  remove: (path: string) => Promise<void>
}

export type BucketConfig = {
  /** Адрес S3 без бакета: https://s3.us-east-005.backblazeb2.com. */
  endpoint: string
  region: string
  bucket: string
  keyId: string
  appKey: string
}

const TIMEOUT_MS = 60_000

const sha256 = (data: string | Buffer) => hash('sha256', data)
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest()

/** Подпись запроса AWS Signature V4: Backblaze проверяет её так же, как Amazon. */
export const signS3 = (
  config: BucketConfig,
  request: { method: string; path: string; bodyHash: string; now: Date },
): Record<string, string> => {
  const stamp = request.now.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const day = stamp.slice(0, 8)
  const scope = `${day}/${config.region}/s3/aws4_request`
  const headers = {
    host: new URL(config.endpoint).host,
    'x-amz-content-sha256': request.bodyHash,
    'x-amz-date': stamp,
  }
  const names = Object.keys(headers).join(';')
  const canonical = [
    request.method,
    request.path,
    '',
    ...Object.entries(headers).map(([name, value]) => `${name}:${value}`),
    '',
    names,
    request.bodyHash,
  ].join('\n')
  const text = ['AWS4-HMAC-SHA256', stamp, scope, sha256(canonical)].join('\n')
  const key = [config.region, 's3', 'aws4_request'].reduce(
    (previous: Buffer, part) => hmac(previous, part),
    hmac(`AWS4${config.appKey}`, day),
  )
  const signature = createHmac('sha256', key).update(text).digest('hex')

  return {
    'x-amz-content-sha256': headers['x-amz-content-sha256'],
    'x-amz-date': stamp,
    authorization: `AWS4-HMAC-SHA256 Credential=${config.keyId}/${scope}, SignedHeaders=${names}, Signature=${signature}`,
  }
}

/** Бакет по протоколу S3. Имена файлов - наши id, буквы и цифры: кодировать в пути нечего. */
export const s3Bucket = (config: BucketConfig): Bucket => {
  const send = async (method: 'GET' | 'PUT' | 'DELETE', path: string, body?: Buffer) => {
    const full = `/${config.bucket}/${path}`
    const response = await fetch(new URL(full, config.endpoint), {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        ...signS3(config, {
          method,
          path: full,
          bodyHash: sha256(body ?? ''),
          now: new Date(),
        }),
        // Бакет сам сверяет байты с отпечатком: испорченная по дороге часть не ляжет.
        ...(body && { 'content-md5': createHash('md5').update(body).digest('base64') }),
      },
      ...(body && { body: new Uint8Array(body) }),
    })

    if (response.ok || response.status === 404) return response

    throw new Error(`бакет ${response.status}: ${(await response.text()).slice(0, 200)}`)
  }

  return {
    put: async (path, bytes) => {
      const response = await send('PUT', path, bytes)

      await response.arrayBuffer()
      if (!response.ok) throw new Error(`бакет ${response.status}: нет такого бакета`)
    },
    get: async (path) => {
      const response = await send('GET', path)
      const bytes = Buffer.from(await response.arrayBuffer())

      return response.ok ? bytes : null
    },
    remove: async (path) => {
      await (await send('DELETE', path)).arrayBuffer()
    },
  }
}
