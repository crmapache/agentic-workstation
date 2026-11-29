/**
 * Сокращения, которые синтез Flux читает мусором (замер ADR 0141): «т. к.» звучало «Тошка,
 * свидетельство», «в т. ч.» - «в тэй чи», «p. ej.» - «padre», «vs.» пропадало. Перед озвучкой
 * они раскрываются словами; в чате текст остаётся как есть. «etc.» синтез читает сам на всех
 * языках - его не трогаем: раскрытие пришлось бы угадывать по языку.
 */

/**
 * Сокращение, чем его сказать и может ли им кончаться фраза. Начало - не середина слова: «т.е.» в
 * «ст.е.» не раскрывать. Фразу кончают только «и т. д.» и «и т. п.»: за «т. к.», «e.g.», «vs.»
 * заглавная - это имя («т. к. Deepgram»), а не новая фраза.
 */
const ABBREVIATIONS: readonly (readonly [RegExp, string, boolean])[] = [
  [/(?<![\p{L}\p{N}])и\s?т\.\s?д\./giu, 'и так далее', true],
  [/(?<![\p{L}\p{N}])и\s?т\.\s?п\./giu, 'и тому подобное', true],
  [/(?<![\p{L}\p{N}])в\s?т\.\s?ч\./giu, 'в том числе', false],
  [/(?<![\p{L}\p{N}])т\.\s?е\./giu, 'то есть', false],
  [/(?<![\p{L}\p{N}])т\.\s?к\./giu, 'так как', false],
  [/(?<![\p{L}\p{N}])напр\./giu, 'например', false],
  [/(?<![\p{L}\p{N}])e\.\s?g\./giu, 'for example', false],
  [/(?<![\p{L}\p{N}])i\.\s?e\./giu, 'that is', false],
  [/(?<![\p{L}\p{N}])vs\./giu, 'versus', false],
  [/(?<![\p{L}\p{N}])p\.\s?ej\./giu, 'por ejemplo', false],
  [/(?<![\p{L}\p{N}])p\.\s?ex\./giu, 'por exemplo', false],
]

/** Точка сокращения кончала и фразу: дальше конец строки или новая фраза с заглавной. */
const NEXT_SENTENCE = /^\s*$|^\s+\p{Lu}/u

/**
 * Последнее слово перед точкой - кусок сокращения, а не конец фразы: буква из сокращений («т.»,
 * «е.», «к.», «д.», «г.») или известное многобуквенное. По нему и озвучка, и поток не режут фразу
 * на «т.» и «е.». Другая одиночная буква кончает фразу: «Выбираю вариант А. Теперь…».
 */
const ABBREVIATION_TAIL = /(?<![\p{L}\p{N}])(?:[текдпчгсegi]|напр|vs|ej|ex)$/iu

/** Кончается ли текст перед точкой сокращением (см. ABBREVIATION_TAIL). */
export const endsWithAbbreviation = (beforeDot: string): boolean =>
  ABBREVIATION_TAIL.test(beforeDot)

const capitalized = (word: string, like: string): string =>
  like[0] && like[0] !== like[0].toLowerCase() ? word[0]?.toUpperCase() + word.slice(1) : word

/**
 * Строка со сказанными словами вместо сокращений. Заглавная у сокращения - заглавная у слов;
 * точка «и т. д.» в конце фразы остаётся концом фразы.
 */
export const expandAbbreviations = (line: string): string =>
  ABBREVIATIONS.reduce(
    (text, [pattern, words, canEnd]) =>
      text.replace(pattern, (found: string, at: number, whole: string) => {
        const rest = whole.slice(at + found.length)

        return capitalized(words, found) + (canEnd && NEXT_SENTENCE.test(rest) ? '.' : '')
      }),
    line,
  )
