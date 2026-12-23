import { all } from './dom.ts'

/** Формулы: KaTeX переводит LaTeX в MathML, рисует сам браузер. Грузится, только когда они есть. */
export const mountFormulas = async () => {
  const nodes = all(document, '[data-tex]')
  if (!nodes.length) return
  const { default: katex } = await import('katex')
  for (const node of nodes) {
    try {
      node.innerHTML = katex.renderToString(node.dataset.tex ?? '', {
        output: 'mathml',
        displayMode: true,
        throwOnError: true,
        trust: false,
      })
    } catch {
      /* непонятая формула остаётся исходным текстом */
    }
  }
}
