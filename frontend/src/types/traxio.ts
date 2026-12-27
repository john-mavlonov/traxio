export type NavSection =
  | 'dashboard'
  | 'campaigns'
  | 'landings'
  | 'offers'
  | 'networks'
  | 'sources'
  | 'domains'
  | 'reports'
  | 'logs'
  | 'settings'

export type StreamType = 'forced' | 'regular' | 'default'
export type FilterRelation = 'AND' | 'OR'
export type FilterMode = 'accept' | 'reject' // Да / Нет

export type FilterCategory = 'Гео' | 'Сеть и клоакинг' | 'Устройство' | 'Параметры' | 'Лимиты и время'

export type FilterValueKind = 'tags' | 'text' | 'preset'

export interface FilterCatalogItem {
  key: string
  label: string
  category: FilterCategory
  kind: FilterValueKind
  placeholder: string
  hint?: string
  suggestions?: string[]
  defaultMode?: FilterMode
  defaultValue?: string
  defaultTags?: string[]
}

export interface StreamFilter {
  id: string
  key: string
  label: string
  mode: FilterMode
  value: string
  tags: string[]
}

export type StreamSchemaType = 'landings_offers' | 'redirect' | 'action'

export interface StreamOfferItem {
  id: string
  offerId: string
  name: string
  weight: number
}

export interface StreamLandingItem {
  id: string
  landingId: string
  name: string
  weight: number
}

export interface Stream {
  id: string
  position: number
  name: string
  type: StreamType
  active: boolean
  weight: number
  schemaType: StreamSchemaType
  actionType:
    | 'local_whitepage'
    | 'redirect_302'
    | 'meta_redirect'
    | 'js_challenge'
    | 'js_preland'
    | 'curl'
    | 'show_404'
    | 'show_html'
    | 'nothing'
    | string
  redirectUrl?: string
  landings: StreamLandingItem[]
  offers: StreamOfferItem[]
  filterRelation: FilterRelation
  filters: StreamFilter[]
  clicks: number
  uniqueClicks: number
  leads: number
  roi: number
  comment?: string
}

export interface CampaignParameter {
  key: string
  name: string
  param: string
  placeholder: string
}

export interface Campaign {
  id: string
  name: string
  groupName?: string
  alias: string
  domain: string
  source: string
  status: 'active' | 'paused' | 'warning'
  smartChRedirect?: boolean
  parameters?: CampaignParameter[]
  clicks: number
  uniqueClicks: number
  botsCount: number
  botsPercent: number
  leads: number
  cr: number
  cost: number
  revenue: number
  profit: number
  roi: number
  streams: Stream[]
}

export interface ClickLogEntry {
  id: string
  time: string
  campaign: string
  stream: string
  ip: string
  country: string
  isp: string
  mobileOperator?: string
  device: string
  os: string
  browser: string
  verdict: 'allowed' | 'bot' | 'proxy' | 'geo_mismatch'
  verdictReason: string
  destination: string
  subId1: string
  subId2?: string
  subId3?: string
  subId4?: string
  subId5?: string
  keyword?: string
  site?: string
  cost?: number
  revenue?: number
  conversions?: number
  conversionStatus?: string
  rawRequest?: string
  userAgent: string
  xRequestedWith?: string
  referer: string
  latencyMs: number
}

export interface TrafficPoint {
  hour: string
  clicks: number
  bots: number
  leads: number
}
