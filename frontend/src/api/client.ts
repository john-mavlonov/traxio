import type { Campaign, ClickLogEntry, Stream } from '../types/traxio'

const TOKEN_KEY = 'traxio_jwt_token'

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setAuthToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken()
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  }
  if (!(init.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(path, { ...init, headers })
  if (res.status === 401) {
    setAuthToken(null)
    throw new Error('UNAUTHORIZED')
  }
  if (!res.ok) {
    const text = await res.text()
    let cleanMsg = text || `Ошибка сервера (HTTP ${res.status})`
    try {
      const parsed = JSON.parse(text)
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        cleanMsg = parsed.error.trim()
      }
    } catch {
      // keep plain text
    }
    throw new Error(cleanMsg)
  }
  return res.json() as Promise<T>
}

export const api = {
  health: async (): Promise<boolean> => {
    try {
      const res = await fetch('/health')
      return res.ok
    } catch {
      return false
    }
  },

  login: (login: string, password: string, totpCode?: string) =>
    request<{ token?: string; requires2fa?: boolean; user?: { id: string; login: string; role: string } }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ login, password, totpCode }),
      },
    ),
  checkAdminPath: (path: string) =>
    fetch(`/api/public/admin-check?path=${encodeURIComponent(path)}`)
      .then((r) => r.json() as Promise<{ isAdminPath: boolean }>)
      .catch(() => ({ isAdminPath: true })),
  shortenPublicUrl: (url: string) =>
    request<{ shortUrl: string; originalUrl: string }>('/api/public/shorten', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
  get2FAStatus: () => request<{ enabled: boolean; login: string }>('/api/auth/2fa'),
  setup2FA: () => request<{ secret: string; otpauthUrl: string }>('/api/auth/2fa/setup', { method: 'POST' }),
  enable2FA: (code: string) =>
    request<{ ok: boolean }>('/api/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) }),
  disable2FA: () => request<{ ok: boolean }>('/api/auth/2fa/disable', { method: 'POST' }),
  listAuditLogs: () => request<any[]>('/api/audit'),
  getBotDBStatus: () =>
    request<{ torNodes: number; crawlerPatterns: number; customUAs: number; customIPs: number; updatedAt: string }>(
      '/api/botdb/status',
    ),
  refreshBotDB: () =>
    request<{ ok: boolean; torNodes: number; crawlerPatterns: number; customUAs: number; customIPs: number }>(
      '/api/botdb/refresh',
      { method: 'POST' },
    ),
  getBotDBRules: () =>
    request<{
      customUAsRaw: string
      customIPsRaw: string
      torNodes: number
      crawlerPatterns: number
      customUAs: number
      customIPs: number
      updatedAt: string
    }>('/api/botdb/rules'),
  saveBotDBRules: (payload: { customUAsRaw: string; customIPsRaw: string }) =>
    request<{ ok: boolean; torNodes: number; crawlerPatterns: number; customUAs: number; customIPs: number }>(
      '/api/botdb/rules',
      { method: 'PUT', body: JSON.stringify(payload) },
    ),
  quickAddBotDB: (kind: 'ua' | 'ip', value: string) =>
    request<{ ok: boolean; alreadyExists: boolean }>('/api/botdb/quick-add', {
      method: 'POST',
      body: JSON.stringify({ kind, value }),
    }),
  quickRemoveBotDB: (kind: 'ua' | 'ip', value: string) =>
    request<{ ok: boolean }>('/api/botdb/quick-remove', {
      method: 'POST',
      body: JSON.stringify({ kind, value }),
    }),
  checkBotDB: (ip: string, ua: string) => {
    const qs = new URLSearchParams()
    if (ip) qs.set('ip', ip)
    if (ua) qs.set('ua', ua)
    return request<{ ip: boolean; ua: boolean }>(`/api/botdb/check?${qs.toString()}`)
  },
  listPostbacks: () => request<any[]>('/api/postbacks'),
  deletePostback: (id: string) =>
    request<{ ok: boolean }>(`/api/postbacks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listConversions: (params: { from?: string; to?: string; status?: string; search?: string; limit?: number }) => {
    const qs = new URLSearchParams()
    if (params.from) qs.set('from', params.from)
    if (params.to) qs.set('to', params.to)
    if (params.status && params.status !== 'all') qs.set('status', params.status)
    if (params.search) qs.set('search', params.search)
    if (params.limit) qs.set('limit', String(params.limit))
    return request<
      {
        clickId: string
        tid: string
        ts: string
        time: string
        status: string
        payout: number
        currency: string
        campaign: string
        offer: string
        subId1: string
        country: string
        ip: string
      }[]
    >(`/api/conversions?${qs.toString()}`)
  },
  updateConversion: (clickId: string, payload: { tid?: string; status: string; payout: number }) =>
    request<{ ok: boolean }>(`/api/conversions/${encodeURIComponent(clickId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteConversion: (clickId: string, tid?: string) => {
    const qs = tid ? `?tid=${encodeURIComponent(tid)}` : ''
    return request<{ ok: boolean }>(`/api/conversions/${encodeURIComponent(clickId)}${qs}`, {
      method: 'DELETE',
    })
  },
  updateCosts: (payload: { campaignId: string; from: string; to: string; totalCost: number; subId1?: string }) =>
    request<{ ok: boolean; clicks: number; cpc: number }>('/api/costs/update', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reorderStreams: (campaignId: string, streamIds: string[]) =>
    request<{ ok: boolean }>(`/api/campaigns/${campaignId}/streams/reorder`, {
      method: 'POST',
      body: JSON.stringify({ streamIds }),
    }),
  simulateClick: (
    campaignId: string,
    payload: { ip: string; userAgent: string; referer: string; language: string; subId1: string; xRequestedWith?: string },
  ) =>
    request<any>(`/api/campaigns/${campaignId}/simulate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  issueDomainSSL: (id: string) =>
    request<{ domain: string; ssl: string; status: string }>(`/api/domains/${id}/issue-ssl`, {
      method: 'POST',
    }),
  updateCredentials: (payload: { currentPassword: string; newLogin: string; newPassword: string }) =>
    request<{ ok: boolean; login: string }>('/api/auth/credentials', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Campaigns & Streams
  listCampaigns: (from?: string, to?: string) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<Campaign[]>(`/api/campaigns${suffix}`)
  },
  createCampaign: (payload: {
    name: string
    groupName?: string
    alias: string
    domain: string
    source: string
    costModel?: string
    costValue?: number
  }) =>
    request<Campaign>('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCampaign: (
    id: string,
    payload: {
      name: string
      groupName?: string
      alias: string
      domain: string
      source: string
      costModel: string
      costValue: number
      status: string
      smartChRedirect?: boolean
      parameters?: { key: string; name: string; param: string; placeholder: string }[]
    },
  ) =>
    request<{ ok: boolean; alias: string }>(`/api/campaigns/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteCampaign: (id: string) => request<{ ok: boolean }>(`/api/campaigns/${id}`, { method: 'DELETE' }),

  createStream: (campaignId: string, stream: Partial<Stream>) =>
    request<Stream>(`/api/campaigns/${campaignId}/streams`, {
      method: 'POST',
      body: JSON.stringify(stream),
    }),
  updateStream: (streamId: string, stream: Stream) =>
    request<Stream>(`/api/streams/${streamId}`, {
      method: 'PUT',
      body: JSON.stringify(stream),
    }),
  listStreamHistory: (streamId: string) =>
    request<{ id: string; actor: string; summary: string; createdAt: string; snapshot: Stream }[]>(
      `/api/streams/${streamId}/history`,
    ),
  deleteStream: (streamId: string) => request<{ ok: boolean }>(`/api/streams/${streamId}`, { method: 'DELETE' }),
  cloneStream: (streamId: string) => request<{ id: string }>(`/api/streams/${streamId}/clone`, { method: 'POST' }),

  // Custom Filter Dictionaries
  listDictionaries: () =>
    request<{ id: string; filterKey: string; label: string; value: string }[]>('/api/dictionaries'),
  listLiveDictionaries: () => request<Record<string, string[]>>('/api/dictionaries/live'),
  searchGeoDictionary: (type: 'region' | 'city', q: string, country?: string) => {
    const qs = new URLSearchParams({ type, q })
    if (country) qs.set('country', country)
    return request<{
      ready: boolean
      items: { value: string; label: string; sublabel?: string; country?: string }[]
    }>(`/api/dictionaries/geo?${qs.toString()}`)
  },
  searchDeviceDictionary: (q: string) => {
    const qs = new URLSearchParams({ q })
    return request<{
      ready: boolean
      items: { value: string; label: string; sublabel?: string }[]
    }>(`/api/dictionaries/devices?${qs.toString()}`)
  },
  addDictionaryOption: (filterKey: string, label: string, value: string) =>
    request<{ id: string; filterKey: string; label: string; value: string }>(`/api/dictionaries/${filterKey}`, {
      method: 'POST',
      body: JSON.stringify({ label, value }),
    }),

  // Landings (ZIP upload & URL)
  listLandings: (from?: string, to?: string) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<any[]>(`/api/landings${suffix}`)
  },
  uploadLandingZip: (formData: FormData) =>
    request<{ id: string; name: string; sizeBytes: number }>('/api/landings', {
      method: 'POST',
      body: formData,
    }),
  createLandingUrl: (payload: { name: string; type: string; group: string; url: string }) =>
    request<{ id: string }>('/api/landings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateLanding: (id: string, payload: FormData | { name: string; type: string; group: string; url: string }) =>
    request<{ ok: boolean }>(`/api/landings/${id}`, {
      method: 'PUT',
      body: payload instanceof FormData ? payload : JSON.stringify(payload),
    }),
  deleteLanding: (id: string) => request<{ ok: boolean }>(`/api/landings/${id}`, { method: 'DELETE' }),
  previewLandingHtml: async (id: string): Promise<string> => {
    const token = getAuthToken()
    const headers: Record<string, string> = {}
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await fetch(`/api/landings/${id}/preview`, { headers })
    if (!res.ok) throw new Error((await res.text()) || 'Не удалось загрузить предпросмотр')
    return res.text()
  },

  // Offers, Networks, Sources, Domains
  listOffers: (from?: string, to?: string) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<any[]>(`/api/offers${suffix}`)
  },
  createOffer: (payload: {
    name: string
    networkId?: string | null
    url: string
    country: string
    payout: number
    dailyCap: number
  }) => request<{ id: string }>('/api/offers', { method: 'POST', body: JSON.stringify(payload) }),
  updateOffer: (
    id: string,
    payload: {
      name: string
      networkId?: string | null
      url: string
      country: string
      payout: number
      dailyCap: number
      status?: string
    },
  ) => request<{ ok: boolean }>(`/api/offers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteOffer: (id: string) => request<{ ok: boolean }>(`/api/offers/${id}`, { method: 'DELETE' }),

  listNetworks: (from?: string, to?: string) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<any[]>(`/api/networks${suffix}`)
  },
  createNetwork: (payload: { name: string; postback: string; offerParams?: string }) =>
    request<{ id: string }>('/api/networks', { method: 'POST', body: JSON.stringify(payload) }),
  updateNetwork: (id: string, payload: { name: string; postback: string; offerParams?: string }) =>
    request<{ ok: boolean }>(`/api/networks/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteNetwork: (id: string) => request<{ ok: boolean }>(`/api/networks/${id}`, { method: 'DELETE' }),

  listSources: (from?: string, to?: string) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<any[]>(`/api/sources${suffix}`)
  },
  createSource: (payload: { name: string; s2s: string; params: string }) =>
    request<{ id: string }>('/api/sources', { method: 'POST', body: JSON.stringify(payload) }),
  updateSource: (id: string, payload: { name: string; s2s: string; params: string }) =>
    request<{ ok: boolean }>(`/api/sources/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteSource: (id: string) => request<{ ok: boolean }>(`/api/sources/${id}`, { method: 'DELETE' }),

  listDomains: () => request<any[]>('/api/domains'),
  createDomain: (domain: string) =>
    request<{ id: string; domain: string; ssl: string; status: string }>('/api/domains', {
      method: 'POST',
      body: JSON.stringify({ domain }),
    }),
  updateDomain: (id: string, defaultCampaignId: string | null) =>
    request<{ ok: boolean; defaultCampaignId: string | null }>(`/api/domains/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ defaultCampaignId }),
    }),
  checkDomain: (id: string) =>
    request<{ domain: string; ssl: string; status: string }>(`/api/domains/${id}/check`, {
      method: 'POST',
    }),
  deleteDomain: (id: string, transferTo?: string) => {
    const qs = transferTo ? `?transferTo=${encodeURIComponent(transferTo)}` : ''
    return request<{ ok: boolean; transferred: number }>(`/api/domains/${id}${qs}`, { method: 'DELETE' })
  },

  // Analytics & Logs
  getDashboard: (params: {
    campaignId: string
    from: string
    to: string
    entities: string[]
    granularity?: 'auto' | 'hourly' | 'daily'
  }) => {
    const qs = new URLSearchParams({
      campaignId: params.campaignId,
      from: params.from,
      to: params.to,
      tzOffset: String(new Date().getTimezoneOffset()),
      entities: params.entities.join(','),
    })
    if (params.granularity && params.granularity !== 'auto') {
      qs.set('granularity', params.granularity)
    }
    return request<any>(`/api/dashboard?${qs.toString()}`)
  },

  queryReport: (payload: {
    g1: string
    g2: string
    g3: string
    from: string
    to: string
    filters?: { field: string; op: string; value: string }[]
  }) =>
    request<{ rows: any[]; queryMs: number }>('/api/reports/query', {
      method: 'POST',
      body: JSON.stringify({ ...payload, tzOffset: new Date().getTimezoneOffset() }),
    }),

  listLogs: (params: {
    verdict?: string
    search?: string
    from?: string
    to?: string
    limit?: number
    offset?: number
    filters?: { field: string; op: string; value: string }[]
  }) => {
    const qs = new URLSearchParams()
    if (params.verdict) qs.set('verdict', params.verdict)
    if (params.search) qs.set('search', params.search)
    if (params.from) qs.set('from', params.from)
    if (params.to) qs.set('to', params.to)
    if (params.limit) qs.set('limit', String(params.limit))
    if (params.offset) qs.set('offset', String(params.offset))
    if (params.filters && params.filters.length > 0) {
      qs.set('filters', JSON.stringify(params.filters))
    }
    return request<{ items: ClickLogEntry[]; total: number } | ClickLogEntry[]>(`/api/logs?${qs.toString()}`)
  },

  // Preferences & Settings
  getPreference: <T = unknown>(key: string) => request<T>(`/api/preferences/${key}`),
  savePreference: (key: string, value: unknown) =>
    request<{ ok: boolean }>(`/api/preferences/${key}`, {
      method: 'PUT',
      body: JSON.stringify(value),
    }),
  getSettings: () => request<Record<string, string>>('/api/settings'),
  getDeviceDBStatus: () => request<{ count: number; ready: boolean; updatedAt: string }>('/api/devicedb/status'),
  refreshDeviceDB: () =>
    request<{ ok: boolean; count: number; ready: boolean; updatedAt: string }>('/api/devicedb/refresh', {
      method: 'POST',
    }),
  saveSettings: (settings: Record<string, string>) =>
    request<{ ok: boolean }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  // Updates (GitHub Releases + GHCR)
  getUpdateStatus: () => request<any>('/api/updates/status'),
  checkUpdatesNow: () => request<any>('/api/updates/check', { method: 'POST' }),
  saveUpdateConfig: (payload: {
    repoUrl: string
    autoCheck: boolean
    intervalMin: number
    githubToken?: string
  }) =>
    request<any>('/api/updates/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  applyUpdate: (tag: string, action: 'update' | 'rollback') =>
    request<{ triggered: boolean; command: string; message: string }>('/api/updates/apply', {
      method: 'POST',
      body: JSON.stringify({ tag, action }),
    }),
  getUpdaterAgentStatus: () =>
    request<{
      configured: boolean
      online: boolean
      connected?: boolean
      running: boolean
      action?: string | null
      tag?: string | null
      startedAt?: string | null
      finishedAt?: string | null
      exitCode?: number | null
      logs?: string[]
      logLines?: string[]
      errorMessage?: string | null
    }>('/api/updates/agent-status'),
}
