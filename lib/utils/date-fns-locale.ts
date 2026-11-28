import { enGB, es } from "date-fns/locale"

/** date-fns texts ("hace 5 minutos") in the language of the screen. */
export function dateFnsLocale(locale: string) {
  return locale === "en" ? enGB : es
}

/** Same choice for toLocaleDateString, so English dates are also day first. */
export function dateLocale(locale: string) {
  return locale === "en" ? "en-GB" : "es-ES"
}
