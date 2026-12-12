import type { HarnessLanguage } from '@shared/harness'

/** Имя языка на нём самом, с заглавной: «Русский», «English». Своих строк у языков нет. */
export const languageName = (language: HarnessLanguage): string => {
  const name = new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language

  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1)
}
