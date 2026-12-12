import type { CampaignParameter } from '../types/traxio'

export function buildTrackingUrl(
  domain: string,
  alias: string,
  parameters?: CampaignParameter[],
): string {
  const host = (domain || window.location.host || 'localhost').trim()
  const cleanHost = host.replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
  const isLocalOrIP =
    cleanHost === 'localhost' ||
    cleanHost.startsWith('localhost:') ||
    cleanHost.startsWith('127.') ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(cleanHost)

  const proto = isLocalOrIP ? 'http' : 'https'
  const base = `${proto}://${cleanHost}/${alias}`
  const active = (Array.isArray(parameters) ? parameters : []).filter((p) => p.param.trim() !== '')
  if (active.length === 0) return base
  const qs = active
    .map((p) => `${encodeURIComponent(p.param.trim())}=${p.placeholder.trim() || `{${p.param.trim()}}`}`)
    .join('&')
  return `${base}?${qs}`
}
