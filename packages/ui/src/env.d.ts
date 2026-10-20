// CSS Modules: имена классов приходят строками, а не известным заранее набором.
declare module '*.module.scss' {
  const classes: Readonly<Record<string, string>>
  export default classes
}

// Файл шрифта адресом в сборке (Vite `?url`): его читает code-font.ts.
declare module '*.woff2?url' {
  const url: string
  export default url
}
