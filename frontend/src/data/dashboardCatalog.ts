import type { SelectOption } from '../components/ui/CustomSelect'

export interface DashboardPreferences {
  metrics: string[]
  funnelMetrics?: string[]
  topEntities: string[]
  topColumns: string[]
  recentClickColumns: string[]
}

export const DEFAULT_FUNNEL_METRICS: string[] = [
  'clicks',
  'unique',
  'lp_views',
  'lp_clicks',
  'registrations',
  'leads',
  'sales',
]

export const FUNNEL_METRICS_OPTIONS: SelectOption[] = [
  { value: 'clicks', label: 'Клики', sublabel: 'Clicks' },
  { value: 'unique', label: 'Уники', sublabel: 'Unique' },
  { value: 'allowed', label: 'Чистый трафик', sublabel: 'Allowed' },
  { value: 'bots', label: 'Боты', sublabel: 'Bots' },
  { value: 'proxies', label: 'Прокси / VPN', sublabel: 'Proxies' },
  { value: 'empty_referrers', label: 'Пустой реферер', sublabel: 'Empty ref' },
  { value: 'lp_views', label: 'LP Просмотры', sublabel: 'LP Views' },
  { value: 'lp_clicks', label: 'LP Клики', sublabel: 'LP Clicks' },
  { value: 'conversions', label: 'Конверсии (всего)', sublabel: 'Conv.' },
  { value: 'registrations', label: 'Регистрации', sublabel: 'Regs' },
  { value: 'leads', label: 'Лиды (холд)', sublabel: 'Leads' },
  { value: 'sales', label: 'Продажи', sublabel: 'Sales' },
  { value: 'deposits', label: 'Депозиты', sublabel: 'Deposits' },
  { value: 'rejected', label: 'Отклонённые', sublabel: 'Rejected' },
]

export const DEFAULT_DASHBOARD_PREFS: DashboardPreferences = {
  metrics: [
    'clicks',
    'unique_clicks_campaign',
    'bots',
    'conversions',
    'cost',
    'revenue_confirmed',
    'profit_confirmed',
    'roi_confirmed',
  ],
  funnelMetrics: DEFAULT_FUNNEL_METRICS,
  topEntities: ['campaigns', 'landings', 'offers', 'sources'],
  topColumns: ['clicks', 'unique_clicks_campaign', 'conversions', 'revenue_confirmed', 'profit_confirmed', 'roi_confirmed'],
  recentClickColumns: ['event_id', 'datetime', 'campaign', 'os', 'browser', 'ip', 'country', 'bot', 'destination'],
}

export const ALL_METRICS_OPTIONS: SelectOption[] = [
  { value: 'clicks', label: 'Клики', sublabel: 'Clicks' },
  { value: 'visitors', label: 'Посетители', sublabel: 'Visitors' },
  { value: 'unique_clicks_campaign', label: 'Уники (кампания)', sublabel: 'UC camp' },
  { value: 'unique_clicks_flow', label: 'Уники (поток)', sublabel: 'UC flow' },
  { value: 'unique_clicks_global', label: 'Уники (глоб.)', sublabel: 'UC global' },
  { value: 'unique_pct_campaign', label: 'Уники % (кампания)', sublabel: 'UC%' },
  { value: 'unique_pct_flow', label: 'Уники % (поток)', sublabel: 'UC% flow' },
  { value: 'unique_pct_global', label: 'Уники % (глоб.)', sublabel: 'UC% glob' },
  { value: 'bots', label: 'Боты', sublabel: 'Bots' },
  { value: 'bot_pct', label: 'Боты %', sublabel: 'Bot %' },
  { value: 'proxies', label: 'Прокси / VPN', sublabel: 'Proxies' },
  { value: 'empty_referrers', label: 'Пустой реферер', sublabel: 'Empty ref' },
  { value: 'conversions', label: 'Конверсии', sublabel: 'Conv.' },
  { value: 'registrations', label: 'Регистрации', sublabel: 'Regs' },
  { value: 'leads', label: 'Лиды (холд)', sublabel: 'Leads' },
  { value: 'sales', label: 'Продажи (подтв.)', sublabel: 'Sales' },
  { value: 'deposits', label: 'Депозиты', sublabel: 'Deps' },
  { value: 'rejected', label: 'Отклонённые', sublabel: 'Rejected' },
  { value: 'trash', label: 'Треш', sublabel: 'Trash' },
  { value: 'approve_pct', label: 'Апрув %', sublabel: 'Approve %' },
  { value: 'cr', label: 'CR — Конверсия', sublabel: 'CR' },
  { value: 'cr_sales', label: 'CR (продажи)', sublabel: 'CR sales' },
  { value: 'cr_deposits', label: 'CR (депозиты)', sublabel: 'CR deps' },
  { value: 'cr_hold', label: 'CR (холд)', sublabel: 'CR hold' },
  { value: 'cr_regs', label: 'CR (регистрации)', sublabel: 'CR regs' },
  { value: 'ucr', label: 'uCR (уники → рег.)', sublabel: 'uCR' },
  { value: 'cr_regs_to_deps', label: 'CR (рег. → деп.)', sublabel: 'Reg→Dep' },
  { value: 'lp_views', label: 'LP просмотры', sublabel: 'LP views' },
  { value: 'lp_clicks', label: 'LP клики', sublabel: 'LP clicks' },
  { value: 'lp_ctr', label: 'LP CTR', sublabel: 'LP CTR' },
  { value: 'cost', label: 'Расход', sublabel: 'Cost' },
  { value: 'revenue_confirmed', label: 'Доход (подтв.)', sublabel: 'Rev conf' },
  { value: 'revenue_all', label: 'Доход (всего)', sublabel: 'Revenue' },
  { value: 'revenue_hold', label: 'Доход (холд)', sublabel: 'Rev hold' },
  { value: 'revenue_deposit', label: 'Доход (депозиты)', sublabel: 'Rev dep' },
  { value: 'revenue_reg', label: 'Доход (рег.)', sublabel: 'Rev reg' },
  { value: 'revenue_rejected', label: 'Доход (отклон.)', sublabel: 'Rev rej' },
  { value: 'revenue_trash', label: 'Доход (треш)', sublabel: 'Rev trash' },
  { value: 'profit_confirmed', label: 'Профит (подтв.)', sublabel: 'Profit' },
  { value: 'profit_all', label: 'Профит (всего)', sublabel: 'Profit all' },
  { value: 'roi_confirmed', label: 'ROI (подтв.)', sublabel: 'ROI' },
  { value: 'roi_all', label: 'ROI (всего)', sublabel: 'ROI all' },
  { value: 'cpc', label: 'CPC — Цена клика', sublabel: 'CPC' },
  { value: 'ucpc', label: 'uCPC — Цена уника', sublabel: 'uCPC' },
  { value: 'ecpc', label: 'eCPC — Цена 1к кликов', sublabel: 'eCPC' },
  { value: 'cpl', label: 'CPL — Цена лида', sublabel: 'CPL' },
  { value: 'cps', label: 'CPS — Цена продажи', sublabel: 'CPS' },
  { value: 'cpa', label: 'CPA — Цена конверсии', sublabel: 'CPA' },
  { value: 'cpr', label: 'CPR — Цена рег.', sublabel: 'CPR' },
  { value: 'cpd', label: 'CPD — Цена депозита', sublabel: 'CPD' },
  { value: 'epc_confirmed', label: 'EPC (подтв.)', sublabel: 'EPC' },
  { value: 'uepc_confirmed', label: 'uEPC (подтв.)', sublabel: 'uEPC' },
  { value: 'epc_all', label: 'EPC (всего)', sublabel: 'EPC all' },
  { value: 'uepc_all', label: 'uEPC (всего)', sublabel: 'uEPC all' },
  { value: 'epc_hold', label: 'EPC (холд)', sublabel: 'EPC hold' },
  { value: 'ecpm_confirmed', label: 'eCPM (подтв.)', sublabel: 'eCPM' },
  { value: 'ecpm_all', label: 'eCPM (всего)', sublabel: 'eCPM all' },
  { value: 'ec_confirmed', label: 'EC (подтв.)', sublabel: 'EC' },
  { value: 'ec_all', label: 'EC (всего)', sublabel: 'EC all' },
]

export const TOP_ENTITIES_OPTIONS: SelectOption[] = [
  { value: 'campaigns', label: 'Кампании', sublabel: 'Campaigns' },
  { value: 'landings', label: 'Лендинги', sublabel: 'Landings' },
  { value: 'offers', label: 'Офферы', sublabel: 'Offers' },
  { value: 'sources', label: 'Источники', sublabel: 'Sources' },
  { value: 'countries', label: 'Страны', sublabel: 'Countries' },
  { value: 'regions', label: 'Регионы', sublabel: 'Regions' },
  { value: 'cities', label: 'Города', sublabel: 'Cities' },
  { value: 'devices', label: 'Типы устройств', sublabel: 'Devices' },
  { value: 'connections', label: 'Типы соединения', sublabel: 'Connection' },
  { value: 'operators', label: 'Мобильные операторы', sublabel: 'Operators' },
  { value: 'isps', label: 'Провайдеры / ISP', sublabel: 'ISP' },
  { value: 'sites', label: 'Сайты / Площадки', sublabel: 'Site' },
  { value: 'sub_id_1', label: 'Sub ID 1', sublabel: 'Sub ID 1' },
  { value: 'sub_id_2', label: 'Sub ID 2', sublabel: 'Sub ID 2' },
  { value: 'sub_id_3', label: 'Sub ID 3', sublabel: 'Sub ID 3' },
  { value: 'sub_id_4', label: 'Sub ID 4', sublabel: 'Sub ID 4' },
  { value: 'sub_id_5', label: 'Sub ID 5', sublabel: 'Sub ID 5' },
  { value: 'keyword', label: 'Keyword', sublabel: 'Keyword' },
]

export const RECENT_CLICKS_COLUMNS_OPTIONS: SelectOption[] = [
  { value: 'event_id', label: 'ID клика', sublabel: 'Event ID' },
  { value: 'datetime', label: 'Дата и время', sublabel: 'Time' },
  { value: 'campaign', label: 'Кампания', sublabel: 'Campaign' },
  { value: 'flow', label: 'Поток', sublabel: 'Flow' },
  { value: 'os', label: 'ОС', sublabel: 'OS' },
  { value: 'os_version', label: 'Версия ОС', sublabel: 'OS Ver' },
  { value: 'browser', label: 'Браузер', sublabel: 'Browser' },
  { value: 'browser_version', label: 'Версия браузера', sublabel: 'Browser Ver' },
  { value: 'ip', label: 'IP', sublabel: 'IP' },
  { value: 'country', label: 'Страна', sublabel: 'Country' },
  { value: 'region', label: 'Регион', sublabel: 'Region' },
  { value: 'city', label: 'Город', sublabel: 'City' },
  { value: 'language', label: 'Язык браузера', sublabel: 'Language' },
  { value: 'device_type', label: 'Устройство', sublabel: 'Device' },
  { value: 'device_model', label: 'Модель телефона', sublabel: 'Model' },
  { value: 'isp', label: 'ISP / Провайдер', sublabel: 'ISP' },
  { value: 'mobile_operator', label: 'Мобильный оператор', sublabel: 'Operator' },
  { value: 'connection_type', label: 'Тип соединения', sublabel: 'Connection' },
  { value: 'x_requested_with', label: 'X-Requested-With', sublabel: 'XRW' },
  { value: 'bot', label: 'Бот / Вердикт', sublabel: 'Bot' },
  { value: 'verdict_reason', label: 'Причина вердикта', sublabel: 'Reason' },
  { value: 'proxy', label: 'Прокси', sublabel: 'Proxy' },
  { value: 'destination', label: 'Назначение', sublabel: 'Destination' },
  { value: 'conversion', label: 'Конверсия', sublabel: 'Conv.' },
  { value: 'revenue', label: 'Доход ($)', sublabel: 'Revenue' },
  { value: 'subid', label: 'Sub ID 1', sublabel: 'Sub ID 1' },
  { value: 'sub_id_2', label: 'Sub ID 2', sublabel: 'Sub ID 2' },
  { value: 'sub_id_3', label: 'Sub ID 3', sublabel: 'Sub ID 3' },
  { value: 'sub_id_4', label: 'Sub ID 4', sublabel: 'Sub ID 4' },
  { value: 'sub_id_5', label: 'Sub ID 5', sublabel: 'Sub ID 5' },
  { value: 'keyword', label: 'Keyword', sublabel: 'Keyword' },
  { value: 'referer', label: 'Реферер', sublabel: 'Referer' },
  { value: 'user_agent', label: 'User-Agent', sublabel: 'UA' },
  { value: 'latency', label: 'Задержка (мс)', sublabel: 'Latency' },
]

export interface TopBlockRow {
  name: string
  clicks: number
  unique: number
  bots: number
  conversions: number
  cost: number
  revenue: number
  profit: number
  roi: number
}

export const TOP_BLOCKS_MOCK: Record<string, TopBlockRow[]> = {
  campaigns: [
    { name: 'US_Nutra_FB', clicks: 54210, unique: 41800, bots: 12410, conversions: 742, cost: 4690, revenue: 8170, profit: 3480, roi: 74.2 },
    { name: 'DE_Crypto_Native', clicks: 38400, unique: 29120, bots: 9254, conversions: 518, cost: 4500, revenue: 7110, profit: 2610, roi: 58.0 },
    { name: 'CA_Dating_Push', clicks: 32150, unique: 24030, bots: 8134, conversions: 390, cost: 3060, revenue: 4330, profit: 1270, roi: 41.5 },
    { name: 'UK_Finance_Ads', clicks: 24160, unique: 17500, bots: 6668, conversions: 192, cost: 2840, revenue: 2420, profit: -420, roi: -14.8 },
  ],
  landings: [
    { name: 'Keto_Story_V3 (ZIP)', clicks: 28410, unique: 22100, bots: 2100, conversions: 492, cost: 2840, revenue: 5410, profit: 2570, roi: 90.5 },
    { name: 'Finanz_DE_News (ZIP)', clicks: 29120, unique: 24100, bots: 3420, conversions: 518, cost: 4500, revenue: 7110, profit: 2610, roi: 58.0 },
    { name: 'Doctor_Review_US (ZIP)', clicks: 19200, unique: 14800, bots: 1980, conversions: 226, cost: 1850, revenue: 2760, profit: 910, roi: 49.2 },
    { name: 'White_Health_Blog_EN', clicks: 12410, unique: 9840, bots: 12410, conversions: 0, cost: 0, revenue: 0, profit: 0, roi: 0 },
  ],
  offers: [
    { name: 'KetoDrops US — CPA $42', clicks: 24100, unique: 19400, bots: 410, conversions: 462, cost: 2710, revenue: 5120, profit: 2410, roi: 88.9 },
    { name: 'QuantumDE — CPL $14', clicks: 29120, unique: 22400, bots: 820, conversions: 518, cost: 4500, revenue: 7110, profit: 2610, roi: 58.0 },
    { name: 'BioBurn Pro US — CPA $38', clicks: 14510, unique: 10010, bots: 290, conversions: 256, cost: 1980, revenue: 3050, profit: 1070, roi: 54.0 },
    { name: 'DateNow CA — SOI $4.5', clicks: 32150, unique: 24030, bots: 1120, conversions: 390, cost: 3060, revenue: 4330, profit: 1270, roi: 41.5 },
  ],
  sources: [
    { name: 'Facebook Ads', clicks: 54210, unique: 41800, bots: 12410, conversions: 742, cost: 4690, revenue: 8170, profit: 3480, roi: 74.2 },
    { name: 'Taboola Native', clicks: 38400, unique: 29120, bots: 9254, conversions: 518, cost: 4500, revenue: 7110, profit: 2610, roi: 58.0 },
    { name: 'RichAds Push', clicks: 32150, unique: 24030, bots: 8134, conversions: 390, cost: 3060, revenue: 4330, profit: 1270, roi: 41.5 },
    { name: 'Google Ads', clicks: 24160, unique: 17500, bots: 6668, conversions: 192, cost: 2840, revenue: 2420, profit: -420, roi: -14.8 },
  ],
  countries: [
    { name: 'US — США', clicks: 48210, unique: 36900, bots: 10820, conversions: 642, cost: 4120, revenue: 7380, profit: 3260, roi: 79.1 },
    { name: 'DE — Германия', clicks: 35800, unique: 27100, bots: 8410, conversions: 478, cost: 4100, revenue: 6520, profit: 2420, roi: 59.0 },
    { name: 'CA — Канада', clicks: 38150, unique: 28930, bots: 9724, conversions: 490, cost: 3630, revenue: 5120, profit: 1490, roi: 41.0 },
    { name: 'GB — Великобритания', clicks: 24160, unique: 17500, bots: 6668, conversions: 192, cost: 2840, revenue: 2420, profit: -420, roi: -14.8 },
    { name: 'Неизвестный', clicks: 2600, unique: 2020, bots: 844, conversions: 40, cost: 400, revenue: 590, profit: 190, roi: 47.5 },
  ],
  regions: [
    { name: 'California (US)', clicks: 14200, unique: 11200, bots: 2900, conversions: 214, cost: 1320, revenue: 2540, profit: 1220, roi: 92.4 },
    { name: 'Texas (US)', clicks: 11800, unique: 9100, bots: 2410, conversions: 162, cost: 1080, revenue: 1860, profit: 780, roi: 72.2 },
    { name: 'Bavaria (DE)', clicks: 10900, unique: 8400, bots: 2150, conversions: 148, cost: 1240, revenue: 2040, profit: 800, roi: 64.5 },
    { name: 'Ontario (CA)', clicks: 15100, unique: 11800, bots: 3210, conversions: 198, cost: 1420, revenue: 2180, profit: 760, roi: 53.5 },
  ],
  cities: [
    { name: 'Los Angeles', clicks: 8940, unique: 7120, bots: 1620, conversions: 138, cost: 840, revenue: 1680, profit: 840, roi: 100.0 },
    { name: 'Berlin', clicks: 9400, unique: 7300, bots: 1980, conversions: 126, cost: 1060, revenue: 1740, profit: 680, roi: 64.2 },
    { name: 'Toronto', clicks: 11200, unique: 8900, bots: 2410, conversions: 152, cost: 1090, revenue: 1680, profit: 590, roi: 54.1 },
    { name: 'London', clicks: 12800, unique: 9400, bots: 3420, conversions: 104, cost: 1490, revenue: 1290, profit: -200, roi: -13.4 },
  ],
  devices: [
    { name: 'Мобильные', clicks: 108420, unique: 84200, bots: 22100, conversions: 1468, cost: 10920, revenue: 17420, profit: 6500, roi: 59.5 },
    { name: 'Десктоп', clicks: 31200, unique: 21400, bots: 12180, conversions: 284, cost: 3410, revenue: 3480, profit: 70, roi: 2.1 },
    { name: 'Планшеты', clicks: 8100, unique: 6150, bots: 1590, conversions: 82, cost: 680, revenue: 1040, profit: 360, roi: 52.9 },
    { name: 'Неизвестный', clicks: 1200, unique: 700, bots: 596, conversions: 8, cost: 80, revenue: 90, profit: 10, roi: 12.5 },
  ],
  connections: [
    { name: 'Мобильный (4G/5G)', clicks: 88400, unique: 71200, bots: 11200, conversions: 1210, cost: 8940, revenue: 14820, profit: 5880, roi: 65.8 },
    { name: 'Wi-Fi / Кабель', clicks: 52100, unique: 37800, bots: 17800, conversions: 618, cost: 5810, revenue: 7060, profit: 1250, roi: 21.5 },
    { name: 'Дата-центр / Хостинг', clicks: 8420, unique: 3450, bots: 7466, conversions: 14, cost: 340, revenue: 150, profit: -190, roi: -55.9 },
  ],
  sites: [
    { name: 'm.facebook.com', clicks: 41200, unique: 32900, bots: 8100, conversions: 588, cost: 3560, revenue: 6420, profit: 2860, roi: 80.3 },
    { name: 'bild.de', clicks: 18400, unique: 14900, bots: 3120, conversions: 268, cost: 2140, revenue: 3620, profit: 1480, roi: 69.2 },
    { name: 'push_zone_441', clicks: 14900, unique: 11400, bots: 3410, conversions: 194, cost: 1420, revenue: 2040, profit: 620, roi: 43.7 },
    { name: '(пусто)', clicks: 12400, unique: 8900, bots: 4920, conversions: 92, cost: 980, revenue: 1090, profit: 110, roi: 11.2 },
  ],
}
