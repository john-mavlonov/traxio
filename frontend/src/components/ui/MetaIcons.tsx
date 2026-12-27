import { Icon } from '@iconify/react'
import {
  HelpCircle,
  Monitor,
  Smartphone,
  Tablet,
  Wifi,
  Signal,
  Server,
  Globe,
  GlobeLock,
  AppWindow,
  Tv,
  Watch,
  Satellite,
  Building2,
  Gamepad2,
} from 'lucide-react'
import { BRAND_LOGOS_READY } from './brandLogos'
void BRAND_LOGOS_READY
import { Tooltip } from './Tooltip'
import { TruncatedCell } from './TruncatedCell'
import { DEFAULT_FILTER_DICTIONARIES } from '../../data/filterDictionaries'

const COUNTRY_NAME_MAP = new Map<string, string>(
  (DEFAULT_FILTER_DICTIONARIES.country ?? []).map((o) => [o.value.toUpperCase(), o.label]),
)

function isUnknownVal(v?: string | null): boolean {
  if (!v) return true
  const s = v.trim().toLowerCase()
  return s === '' || s === '__unknown__' || s === 'unknown' || s === 'неизвестный' || s === 'неизвестно' || s === '—'
}

export function UnknownBadge({ label = 'Неизвестно' }: { label?: string }) {
  return (
    <Tooltip content={label}>
      <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#1A2133] border border-[#2C3752] text-slate-400 hover:text-slate-200 hover:border-[#3B82F6]/50 transition-colors">
        <HelpCircle className="w-3.5 h-3.5" />
      </span>
    </Tooltip>
  )
}

export function CountryBadge({ code }: { code?: string | null }) {
  if (isUnknownVal(code)) {
    return <UnknownBadge label="Страна не определена" />
  }
  const iso = String(code).trim().toUpperCase()
  const lower = iso.toLowerCase()
  const fullName = COUNTRY_NAME_MAP.get(iso) || iso
  const tooltipText =
    fullName === iso || fullName.includes(`(${iso})`) ? fullName : `${fullName} (${iso})`
  const validIso = /^[a-z]{2}$/.test(lower)
  return (
    <Tooltip content={tooltipText}>
      <span className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md bg-[#0D121D] border border-[#1E2638] hover:border-[#2C3752] transition-colors">
        {validIso ? (
          <span
            className={`fi fi-${lower} rounded-[2px] shadow-xs shrink-0`}
            style={{ width: 17, height: 12, display: 'inline-block', backgroundSize: 'cover' }}
          />
        ) : (
          <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        )}
        <span className="font-mono text-[11.5px] font-medium text-slate-200 leading-none">{iso}</span>
      </span>
    </Tooltip>
  )
}

/* ==================== OS OFFICIAL LOGOS ==================== */
export function OSIcon({ value }: { value?: string | null }) {
  if (isUnknownVal(value)) {
    return <UnknownBadge label="ОС не определена" />
  }
  const raw = String(value).trim()
  const v = raw.toLowerCase()

  let icon: React.ReactNode
  let boxCls = 'bg-[#131926] border-[#243047]'

  if (v.includes('windows')) {
    boxCls = 'bg-[#0D1422] border-[#1E2E4A]'
    icon = <Icon icon="logos:microsoft-windows-icon" width={14} height={14} />
  } else if (v.includes('android')) {
    boxCls = 'bg-[#0D1815] border-[#1B3A30]'
    icon = <Icon icon="logos:android-icon" width={15} height={15} />
  } else if (v.includes('ios') || v.includes('mac') || v.includes('iphone') || v.includes('ipad')) {
    boxCls = 'bg-[#151A26] border-[#2A3347]'
    icon = <Icon icon="logos:apple" width={13} height={15} className="invert opacity-90" />
  } else if (v.includes('ubuntu')) {
    boxCls = 'bg-[#1B1412] border-[#3D251C]'
    icon = <Icon icon="logos:ubuntu" width={14} height={14} />
  } else if (v.includes('linux')) {
    boxCls = 'bg-[#1A1710] border-[#3B321C]'
    icon = <Icon icon="logos:linux-tux" width={14} height={15} />
  } else if (v.includes('playstation') || v.includes('xbox')) {
    boxCls = 'bg-[#12162A] border-[#263264]'
    icon = <Gamepad2 className="w-3.5 h-3.5 text-indigo-300" />
  } else if (v.includes('tizen') || v.includes('webos')) {
    boxCls = 'bg-[#0F1B24] border-[#1F3A4D]'
    icon = <Tv className="w-3.5 h-3.5 text-sky-300" />
  } else if (v.includes('harmony') || v.includes('hyperos') || v.includes('fire os') || v.includes('kaios')) {
    boxCls = 'bg-[#1A1526] border-[#352852]'
    icon = <Smartphone className="w-3.5 h-3.5 text-violet-300" />
  } else {
    icon = <Monitor className="w-3.5 h-3.5 text-slate-300" />
  }

  return (
    <Tooltip content={raw}>
      <span
        className={`inline-flex items-center justify-center w-6.5 h-6 rounded-md border transition-colors ${boxCls}`}
      >
        {icon}
      </span>
    </Tooltip>
  )
}

/* ==================== BROWSER OFFICIAL LOGOS ==================== */
export function BrowserIcon({ value }: { value?: string | null }) {
  if (isUnknownVal(value)) {
    return <UnknownBadge label="Браузер не определён" />
  }
  const raw = String(value).trim()
  const v = raw.toLowerCase()

  let icon: React.ReactNode
  let boxCls = 'bg-[#131926] border-[#243047]'

  if (v.includes('chrome')) {
    boxCls = 'bg-[#111827] border-[#24324B]'
    icon = <Icon icon="logos:chrome" width={15} height={15} />
  } else if (v.includes('safari')) {
    boxCls = 'bg-[#0E1826] border-[#1E3654]'
    icon = <Icon icon="logos:safari" width={15} height={15} />
  } else if (v.includes('firefox')) {
    boxCls = 'bg-[#1C1414] border-[#3F2622]'
    icon = <Icon icon="logos:firefox" width={15} height={15} />
  } else if (v.includes('edge')) {
    boxCls = 'bg-[#0E1B24] border-[#1D3C4E]'
    icon = <Icon icon="logos:microsoft-edge" width={15} height={15} />
  } else if (v.includes('opera')) {
    boxCls = 'bg-[#1E1217] border-[#421F2D]'
    icon = <Icon icon="logos:opera" width={15} height={15} />
  } else if (v.includes('brave')) {
    boxCls = 'bg-[#1C1412] border-[#3D241C]'
    icon = <Icon icon="logos:brave" width={15} height={15} />
  } else if (v.includes('vivaldi')) {
    boxCls = 'bg-[#1E1216] border-[#421F2A]'
    icon = <Icon icon="logos:vivaldi-icon" width={15} height={15} />
  } else if (v.includes('telegram')) {
    boxCls = 'bg-[#0E1A26] border-[#1D3B56]'
    icon = <Icon icon="logos:telegram" width={15} height={15} />
  } else if (v.includes('instagram')) {
    boxCls = 'bg-[#1D1320] border-[#3F2347]'
    icon = <Icon icon="logos:instagram-icon" width={14} height={14} />
  } else if (v.includes('tiktok')) {
    boxCls = 'bg-[#151822] border-[#2D3347]'
    icon = <Icon icon="logos:tiktok-icon" width={13} height={15} />
  } else if (v.includes('facebook')) {
    boxCls = 'bg-[#0F172A] border-[#1E3460]'
    icon = <Icon icon="logos:facebook" width={15} height={15} />
  } else if (v.includes('samsung')) {
    boxCls = 'bg-[#17162E] border-[#312E6B]'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5">
        <circle cx="12" cy="12" r="5.5" fill="#818CF8" />
        <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-24 12 12)" fill="none" stroke="#E0E7FF" strokeWidth="1.8" />
      </svg>
    )
  } else if (v.includes('yandex')) {
    boxCls = 'bg-[#1F1215] border-[#4A1D24]'
    icon = <span className="font-bold text-[11px] text-[#F87171] leading-none">Я</span>
  } else if (v.includes('snapchat')) {
    boxCls = 'bg-[#221F0E] border-[#4D441A]'
    icon = <span className="font-bold text-[10px] text-[#FACC15] leading-none">SC</span>
  } else if (v.includes('wechat')) {
    boxCls = 'bg-[#0D1E15] border-[#1B472E]'
    icon = <span className="font-bold text-[10px] text-[#4ADE80] leading-none">WC</span>
  } else if (v.includes('line')) {
    boxCls = 'bg-[#0D1F14] border-[#194A2A]'
    icon = <span className="font-bold text-[10px] text-[#22C55E] leading-none">LN</span>
  } else if (v.includes('duckduckgo')) {
    boxCls = 'bg-[#211511] border-[#4A281D]'
    icon = <span className="font-bold text-[10px] text-[#FB923C] leading-none">DD</span>
  } else if (v.includes('uc browser')) {
    boxCls = 'bg-[#211710] border-[#4D321C]'
    icon = <span className="font-bold text-[10px] text-[#F59E0B] leading-none">UC</span>
  } else if (v.includes('mi browser')) {
    boxCls = 'bg-[#221610] border-[#4D2D1B]'
    icon = <span className="font-bold text-[10px] text-[#FB923C] leading-none">Mi</span>
  } else if (v.includes('huawei')) {
    boxCls = 'bg-[#211216] border-[#4C1E2B]'
    icon = <span className="font-bold text-[10px] text-[#F43F5E] leading-none">HW</span>
  } else {
    icon = <Globe className="w-3.5 h-3.5 text-slate-300" />
  }

  return (
    <Tooltip content={raw}>
      <span
        className={`inline-flex items-center justify-center w-6.5 h-6 rounded-md border transition-colors ${boxCls}`}
      >
        {icon}
      </span>
    </Tooltip>
  )
}

/* ==================== DEVICE TYPE ICON ==================== */
export function DeviceIcon({ value }: { value?: string | null }) {
  if (isUnknownVal(value)) {
    return <UnknownBadge label="Устройство не определено" />
  }
  const raw = String(value).trim()
  const v = raw.toLowerCase()
  if (v.includes('mobile') || v.includes('мобиль') || v.includes('phone')) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#A78BFA]/10 border border-[#A78BFA]/25 text-[#C4B5FD]">
          <Smartphone className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('tablet') || v.includes('планшет')) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#38BDF8]/10 border border-[#38BDF8]/25 text-[#7DD3FC]">
          <Tablet className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('tv') || v.includes('консоль')) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#6366F1]/10 border border-[#6366F1]/25 text-[#A5B4FC]">
          <Tv className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('носим') || v.includes('wear') || v.includes('watch')) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#EC4899]/10 border border-[#EC4899]/25 text-[#F9A8D4]">
          <Watch className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }
  return (
    <Tooltip content={raw}>
      <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#3B82F6]/10 border border-[#3B82F6]/25 text-[#93C5FD]">
        <Monitor className="w-3.5 h-3.5" />
      </span>
    </Tooltip>
  )
}

/* ==================== CONNECTION TYPE ICON ==================== */
export function ConnectionIcon({ value }: { value?: string | null }) {
  if (isUnknownVal(value)) {
    return <UnknownBadge label="Тип соединения не определён" />
  }
  const raw = String(value).trim()
  const v = raw.toLowerCase()

  if (
    v.includes('дата-центр') ||
    v.includes('датацентр') ||
    v.includes('datacenter') ||
    v.includes('hosting') ||
    v.includes('хостинг') ||
    v.includes('vps') ||
    v.includes('server')
  ) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#F59E0B]/12 border border-[#F59E0B]/30 text-[#FBBF24]">
          <Server className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }

  if (v.includes('tor')) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#A855F7]/12 border border-[#A855F7]/30 text-[#C084FC]">
          <GlobeLock className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }

  if (v.includes('спутник') || v.includes('satellite') || v.includes('starlink')) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#06B6D4]/12 border border-[#06B6D4]/30 text-[#22D3EE]">
          <Satellite className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }

  if (v.includes('корпорат') || v.includes('corporate') || v.includes('офис')) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#8B5CF6]/12 border border-[#8B5CF6]/30 text-[#C4B5FD]">
          <Building2 className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }

  if (v.includes('mobile') || v.includes('мобиль') || v.includes('4g') || v.includes('5g') || v.includes('cell')) {
    return (
      <Tooltip content={raw}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#10B981]/10 border border-[#10B981]/25 text-[#34D399]">
          <Signal className="w-3.5 h-3.5" />
        </span>
      </Tooltip>
    )
  }

  return (
    <Tooltip content={raw}>
      <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#3B82F6]/10 border border-[#3B82F6]/25 text-[#60A5FA]">
        <Wifi className="w-3.5 h-3.5" />
      </span>
    </Tooltip>
  )
}

/* ==================== X-REQUESTED-WITH (WEBVIEW APP) ICON ==================== */
export function XRWIcon({ value }: { value?: string | null }) {
  if (!value || value.trim() === '' || value === '(пусто)') {
    return <span className="text-slate-600">—</span>
  }
  const raw = value.trim()
  const v = raw.toLowerCase()

  if (v.includes('telegram')) {
    return (
      <Tooltip content={`Telegram (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#0E1A26] border border-[#1D3B56]">
          <Icon icon="logos:telegram" width={15} height={15} />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('instagram')) {
    return (
      <Tooltip content={`Instagram (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#1D1320] border border-[#3F2347]">
          <Icon icon="logos:instagram-icon" width={14} height={14} />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('musically') || v.includes('tiktok') || v.includes('trill')) {
    return (
      <Tooltip content={`TikTok (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#151822] border border-[#2D3347]">
          <Icon icon="logos:tiktok-icon" width={13} height={15} />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('facebook') || v.includes('katana') || v.includes('orca')) {
    return (
      <Tooltip content={`Facebook (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#0F172A] border border-[#1E3460]">
          <Icon icon="logos:facebook" width={15} height={15} />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('whatsapp')) {
    return (
      <Tooltip content={`WhatsApp (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#0D1C16] border border-[#1A4232]">
          <Icon icon="logos:whatsapp-icon" width={15} height={15} />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('youtube')) {
    return (
      <Tooltip content={`YouTube (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#1F1215] border border-[#4A1D24]">
          <Icon icon="logos:youtube-icon" width={15} height={12} />
        </span>
      </Tooltip>
    )
  }
  if (v.includes('vkontakte')) {
    return (
      <Tooltip content={`VK (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#3B82F6]/15 border border-[#3B82F6]/35 text-[#60A5FA] font-bold text-[10px]">
          VK
        </span>
      </Tooltip>
    )
  }
  return (
    <Tooltip content={raw}>
      <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#161C2C] border border-[#2C3752] text-slate-300">
        <AppWindow className="w-3.5 h-3.5" />
      </span>
    </Tooltip>
  )
}

/* ==================== DESTINATION BADGE (JS / JS-блок / 302) ==================== */
export function DestinationBadge({
  destination,
  verdictReason,
  maxWidth = 190,
}: {
  destination?: string | null
  verdictReason?: string | null
  maxWidth?: number
}) {
  const raw = (destination || '').trim()
  if (!raw || raw === '—') {
    return <span className="text-slate-600">—</span>
  }

  const reason = (verdictReason || '').trim()

  if (raw.startsWith('JS-блок')) {
    let target = ''
    if (raw.startsWith('JS-блок → ')) {
      target = raw.slice('JS-блок → '.length).trim()
    } else if (raw.includes('нет JS')) {
      target = 'нет JS'
    } else if (raw.includes('бот')) {
      target = 'бот'
    }
    let tip = 'JS-проверка не пройдена'
    if (reason.includes('JS-антибот:')) {
      const idx = reason.indexOf('JS-антибот:')
      tip = reason.slice(idx).trim()
    } else if (reason.includes('не выполнил JavaScript') || raw.includes('нет JS')) {
      tip = 'Клиент не выполнил JavaScript (бот без JS или таймаут)'
    } else if (reason) {
      tip = reason
    }
    return (
      <div className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
        <Tooltip content={tip}>
          <span className="inline-flex items-center shrink-0 px-1.5 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-[#FBBF24] text-[10.5px] font-semibold leading-none tracking-wide cursor-default">
            JS-блок
          </span>
        </Tooltip>
        {target && <TruncatedCell text={target} maxWidth={Math.max(60, maxWidth - 68)} className="text-slate-300" />}
      </div>
    )
  }

  if (raw.startsWith('JS → ')) {
    const target = raw.slice('JS → '.length).trim()
    let tip = 'JS-проверка пройдена'
    const m = reason.match(/JS-проверка пройдена\s*\([^)]+\)/i)
    if (m) {
      tip = m[0]
    }
    return (
      <div className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
        <Tooltip content={tip}>
          <span className="inline-flex items-center shrink-0 px-1.5 py-0.5 rounded bg-[#10B981]/15 border border-[#10B981]/30 text-[#34D399] text-[10.5px] font-semibold leading-none tracking-wide cursor-default">
            JS
          </span>
        </Tooltip>
        <TruncatedCell text={target} maxWidth={Math.max(60, maxWidth - 38)} className="text-slate-200" />
      </div>
    )
  }

  if (raw.startsWith('302+CH → ')) {
    const target = raw.slice('302+CH → '.length).trim()
    return (
      <div className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
        <Tooltip content="Умный HTTP 302 с Client Hints (получены модель и версия ОС)">
          <span className="inline-flex items-center shrink-0 px-1.5 py-0.5 rounded bg-[#3B82F6]/15 border border-[#3B82F6]/35 text-[#60A5FA] text-[10.5px] font-semibold leading-none tracking-wide cursor-default">
            302
          </span>
        </Tooltip>
        <TruncatedCell text={target} maxWidth={Math.max(60, maxWidth - 42)} className="text-slate-200" />
      </div>
    )
  }

  if (raw.startsWith('302 → ')) {
    const target = raw.slice('302 → '.length).trim()
    return (
      <div className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
        <Tooltip content="Обычный HTTP 302 редирект">
          <span className="inline-flex items-center shrink-0 px-1.5 py-0.5 rounded bg-[#3B82F6]/15 border border-[#3B82F6]/35 text-[#60A5FA] text-[10.5px] font-semibold leading-none tracking-wide cursor-default">
            302
          </span>
        </Tooltip>
        <TruncatedCell text={target} maxWidth={Math.max(60, maxWidth - 42)} className="text-slate-200" />
      </div>
    )
  }

  return <TruncatedCell text={raw} maxWidth={maxWidth} />
}
