import { useCallback, useEffect, useState } from 'react'

function readHashParam(key: string): string | null {
  const hash = window.location.hash || ''
  const qIdx = hash.indexOf('?')
  if (qIdx === -1) return null
  const params = new URLSearchParams(hash.slice(qIdx + 1))
  return params.get(key)
}

function writeHashParam(key: string, value: string, defaultValue: string) {
  const rawHash = window.location.hash || '#/'
  const qIdx = rawHash.indexOf('?')
  const basePath = qIdx === -1 ? rawHash : rawHash.slice(0, qIdx)
  const params = new URLSearchParams(qIdx === -1 ? '' : rawHash.slice(qIdx + 1))
  if (value === defaultValue) {
    params.delete(key)
  } else {
    params.set(key, value)
  }
  const qs = params.toString()
  const nextHash = qs ? `${basePath}?${qs}` : basePath
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + nextHash)
  }
}

/**
 * Universal hook for persisting any page's active tab / sub-category in the URL hash query
 * (e.g. #/settings?tab=updates, #/logs?tab=postbacks).
 * Any future section/tab using this hook automatically preserves its state on F5 reload.
 */
export function useHashTab<T extends string>(
  paramKey: string,
  defaultValue: T,
  allowedValues?: readonly T[],
): [T, (next: T) => void] {
  const resolve = useCallback((): T => {
    const v = readHashParam(paramKey)
    if (!v) return defaultValue
    if (allowedValues && !allowedValues.includes(v as T)) return defaultValue
    return v as T
  }, [paramKey, defaultValue, allowedValues])

  const [value, setValueState] = useState<T>(resolve)

  const setValue = useCallback(
    (next: T) => {
      setValueState(next)
      writeHashParam(paramKey, next, defaultValue)
    },
    [paramKey, defaultValue],
  )

  useEffect(() => {
    const onHashChange = () => setValueState(resolve())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [resolve])

  return [value, setValue]
}
