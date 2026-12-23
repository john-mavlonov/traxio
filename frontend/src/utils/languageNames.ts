const UNKNOWN_MARKERS = new Set(['', '__unknown__', 'unknown', 'неизвестно', 'неизвестный', '—', '-'])

let ruDisplayNames: Intl.DisplayNames | null = null
try {
  if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
    ruDisplayNames = new Intl.DisplayNames(['ru'], { type: 'language' })
  }
} catch {
  ruDisplayNames = null
}

// Fallback dictionary for browsers without Intl.DisplayNames or edge codes
const FALLBACK_LANGUAGES: Record<string, string> = {
  ru: 'Русский',
  en: 'Английский',
  uk: 'Украинский',
  be: 'Белорусский',
  kk: 'Казахский',
  uz: 'Узбекский',
  tg: 'Таджикский',
  ky: 'Киргизский',
  az: 'Азербайджанский',
  hy: 'Армянский',
  ka: 'Грузинский',
  tr: 'Турецкий',
  de: 'Немецкий',
  fr: 'Французский',
  es: 'Испанский',
  pt: 'Португальский',
  it: 'Итальянский',
  pl: 'Польский',
  nl: 'Нидерландский',
  cs: 'Чешский',
  ro: 'Румынский',
  bg: 'Болгарский',
  el: 'Греческий',
  ar: 'Арабский',
  he: 'Иврит',
  fa: 'Персидский',
  hi: 'Хинди',
  bn: 'Бенгальский',
  ur: 'Урду',
  zh: 'Китайский',
  ja: 'Японский',
  ko: 'Корейский',
  vi: 'Вьетнамский',
  th: 'Тайский',
  id: 'Индонезийский',
  ms: 'Малайский',
  sw: 'Суахили',
  sv: 'Шведский',
  no: 'Норвежский',
  da: 'Датский',
  fi: 'Финский',
  hu: 'Венгерский',
  sr: 'Сербский',
  hr: 'Хорватский',
  sk: 'Словацкий',
  lt: 'Литовский',
  lv: 'Латышский',
  et: 'Эстонский',
}

function capitalizeFirst(s: string): string {
  if (!s) return s
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * Formats an ISO-639 language code (e.g. "ru", "en", "tr") into a human-readable Russian label:
 * "Русский (ru)", "Английский (en)", etc.
 */
export function formatLanguageName(raw: string | null | undefined, includeCode = true): string {
  const trimmed = (raw ?? '').trim()
  if (!trimmed || UNKNOWN_MARKERS.has(trimmed.toLowerCase())) {
    return 'Неизвестный'
  }
  // Extract primary subtag (e.g. "ru-RU" -> "ru")
  const primary = trimmed.split(/[-_]/)[0].toLowerCase()
  let label = ''
  if (ruDisplayNames) {
    try {
      const resolved = ruDisplayNames.of(primary)
      if (resolved && resolved.toLowerCase() !== primary) {
        label = capitalizeFirst(resolved)
      }
    } catch {
      // ignore invalid subtag
    }
  }
  if (!label && FALLBACK_LANGUAGES[primary]) {
    label = FALLBACK_LANGUAGES[primary]
  }
  if (!label) {
    return trimmed
  }
  return includeCode ? `${label} (${primary})` : label
}
