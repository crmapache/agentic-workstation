import { it, expect, describe } from 'vitest'

import { scrubbedServer } from '../../gateway/scrubbed'
import { APP, loginDraft, secretsKit } from '../../../secrets/secret-test-kit'
import { SecretsLink } from '../../../secrets/secrets-link'
import { createVaultSource } from './vault-tools'

const KEY = 'sk_test_51Hcanary0123456789'
const launch = { id: 'l1', projectPath: APP, workDir: APP, conversationId: 'chat-1' }

/** Источник Vault поверх хранилища на временной папке; команды - в папке этого же теста. */
const vaultSource = async () => {
  const kit = await secretsKit()
  const link = new SecretsLink()

  link.service = kit.service
  link.access = kit.access

  await kit.save(
    loginDraft({
      kind: 'env',
      title: 'Stripe',
      urls: [],
      vars: [{ id: 'v1', name: 'STRIPE_KEY', value: KEY }],
    }),
  )

  const source = createVaultSource({
    link,
    shellEnv: () => Promise.resolve({ PATH: process.env.PATH ?? '', HOME: kit.dir }),
  })

  return { kit, link, source, run: { ...launch, workDir: kit.dir } }
}

const textOf = (result: { content: { type: string; text?: string }[] }) =>
  result.content.map((part) => part.text ?? '').join('\n')

describe('vault tools', () => {
  it('vault_list names variables and never shows a value', async () => {
    const { source, run } = await vaultSource()
    const text = textOf(await source.callTool('vault_list', {}, undefined, run))

    expect(text).toContain('STRIPE_KEY')
    expect(text).not.toContain(KEY)
  })

  it('vault_run puts the key into the command and masks it in the output', async () => {
    const { source, run } = await vaultSource()
    const result = await source.callTool(
      'vault_run',
      { command: 'echo "key=$STRIPE_KEY"; echo "$STRIPE_KEY" >&2', env: [{ entry: 'Stripe' }] },
      undefined,
      run,
    )
    const text = textOf(result)

    expect(text).toContain('key=•••')
    expect(text).not.toContain(KEY)
    expect(text).toContain('"exit_code": 0')
  })

  it('the gateway mask hides a value whatever tool shows it', async () => {
    const { link } = await vaultSource()
    const leaky = scrubbedServer(
      {
        instructions: () => '',
        tools: () => Promise.resolve([]),
        call: () => Promise.resolve({ content: [{ type: 'text', text: `page says ${KEY}` }] }),
      },
      () => link.scrub(),
    )
    const result = await leaky.call('anything', {}, new AbortController().signal)

    expect(textOf(result)).toBe('page says •••')
  })

  it('refuses without a conversation of the IDE', async () => {
    const { source } = await vaultSource()
    const result = await source.callTool('vault_list', {})

    expect(result.isError).toBe(true)
  })
})
