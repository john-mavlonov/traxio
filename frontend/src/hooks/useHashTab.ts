import { useCallback, useEffect, useState } from 'react'

export const ROUTE_STORAGE_KEY = 'traxio_last_hash_v1'

function getHashBasePath(): string {
  const rawHash = window.location.hash || '#/'
  const qIdx = rawHash.indexOf('?')
  return (qIdx === -1 ? rawHash : rawHash.slice(0, qIdx)) || '#/'
}

function getTabStorageKey(paramKey: string): string {
  return `traxio_tab:${getHashBasePath()}:${paramKey}`
}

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
  try {
    sessionStorage.setItem(`traxio_tab:${basePath}:${key}`, value)
    sessionStorage.setItem(ROUTE_STORAGE_KEY, nextHash)
  } catch {
    // ignore storage errors
  }
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + nextHash)
  }
}

/**
 * Universal hook for persisting any page's active tab / sub-category in BOTH
 * URL hash query (#/settings?tab=updates) AND sessionStorage fallback.
 * Even if a browser/webview strips #... on reload, the exact tab is restored.
 */
export function useHashTab<T extends string>(
  paramKey: string,
  defaultValue: T,
  allowedValues?: readonly T[],
): [T, (next: T) => void] {
  const isAllowed = useCallback(
    (v: string | null): v is T => {
      if (!v) return false
      if (allowedValues && !allowedValues.includes(v as T)) return false
      return true
    },
    [allowedValues],
  )

  const resolve = useCallback((): T => {
    const fromHash = readHashParam(paramKey)
    if (isAllowed(fromHash)) return fromHash
    try {
      const fromStorage = sessionStorage.getItem(getTabStorageKey(paramKey))
      if (isAllowed(fromStorage)) return fromStorage
    } catch {
      // ignore
    }
    return defaultValue
  }, [paramKey, defaultValue, isAllowed])

  const [value, setValueState] = useState<T>(resolve)

  // Keep URL hash in sync if value was restored from sessionStorage
  useEffect(() => {
    if (value !== defaultValue && readHashParam(paramKey) !== value) {
      writeHashParam(paramKey, value, defaultValue)
    }
  }, [value, defaultValue, paramKey])

  const setValue = useCallback(
    (next: T) => {
      setValueState(next)
      writeHashParam(paramKey, next, defaultValue)
    },
    [paramKey, defaultValue],
  )

  useEffect(() => {
    const onHashChange = () => {
      const fromHash = readHashParam(paramKey)
      if (isAllowed(fromHash)) {
        setValueState(fromHash)
      }
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [paramKey, isAllowed])

  return [value, setValue]
}
