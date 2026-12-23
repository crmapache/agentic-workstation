import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { ROOT } from './files.mjs'

/** Одна часть работы в своём процессе: итог - текст нарушений, пустой - чисто. */

const absolute = (files) => files.map((file) => join(ROOT, file))

const RUN = {
  eslint: async (files) => {
    const { ESLint } = await import('eslint')
    const eslint = new ESLint({ cwd: ROOT, globInputPaths: false, warnIgnored: false })
    const results = await eslint.lintFiles(absolute(files))

    return (await eslint.loadFormatter('stylish')).format(results)
  },
  stylelint: async (files) => {
    const { default: stylelint } = await import('stylelint')
    const { errored, report } = await stylelint.lint({
      cwd: ROOT,
      files: absolute(files),
      globbyOptions: { expandDirectories: false },
      formatter: 'string',
    })

    return errored ? report : ''
  },
  prettier: async (files) => {
    const prettier = await import('prettier')
    const ignorePath = [join(ROOT, '.gitignore'), join(ROOT, '.prettierignore')]
    const wrong = []

    for (const file of absolute(files)) {
      const { ignored, inferredParser } = await prettier.getFileInfo(file, { ignorePath })
      if (ignored || !inferredParser) continue
      const options = { ...(await prettier.resolveConfig(file)), filepath: file }
      // Не разобрался - нарушение этого файла, а не обрыв всей части.
      const isFine = await prettier.check(await readFile(file, 'utf8'), options).catch(() => false)
      if (!isFine) wrong.push(file)
    }

    return wrong.length === 0
      ? ''
      : `Не по формату, поправит \`pnpm exec prettier --write <файл>\`:\n${wrong.join('\n')}\n`
  },
}

process.once('message', ({ tool, files }) => {
  RUN[tool](files)
    .catch((error) => `${tool} упал: ${error?.stack ?? error}\n`)
    .then((report) => process.send({ report }, () => process.exit()))
})
