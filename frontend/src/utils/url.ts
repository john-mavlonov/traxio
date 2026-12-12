export function buildTrackingUrl(domain: string, alias: string): string {
  const host = (domain || window.location.host || 'localhost').trim()
  const cleanHost = host.replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
  const isLocalOrIP =
    cleanHost === 'localhost' ||
    cleanHost.startsWith('localhost:') ||
    cleanHost.startsWith('127.') ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(cleanHost)

  const proto = isLocalOrIP ? 'http' : 'https'
  return `${proto}://${cleanHost}/t/${alias}`
}
