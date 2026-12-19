import { it, expect, describe } from 'vitest'

import { scrubbedServer } from '../../gateway/scrubbed'
import { SecretEdits } from '../../../secrets/secret-edits'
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
  link.edits = new SecretEdits(kit.access, kit.service)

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

  it('vault_update and vault_delete wait for the card and do what the person allowed', async () => {
    const { kit, link, source, run } = await vaultSource()
    const answers = [true, false]

    if (link.edits) link.edits.confirm = () => Promise.resolve(answers.shift() ?? false)

    const updated = textOf(
      await source.callTool(
        'vault_update',
        { entry: 'Stripe', add_variables: ['STRIPE_SECRET'], fields: { Mode: 'test' } },
        undefined,
        run,
      ),
    )

    expect(updated).toContain('+ variable STRIPE_SECRET')
    expect(updated).not.toContain(KEY)

    const refused = await source.callTool('vault_delete', { entry: 'Stripe' }, undefined, run)

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain('did not allow deleting "Stripe"')
    expect(kit.book.all().filter((entry) => !entry.deleted)).toHaveLength(1)
  })

  it('vault_update refuses arguments of the wrong shape in words', async () => {
    const { source, run } = await vaultSource()
    const result = await source.callTool(
      'vault_update',
      { entry: 'Stripe', fields: { Mode: 1 } },
      undefined,
      run,
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('"fields" must be an object')
  })
})
