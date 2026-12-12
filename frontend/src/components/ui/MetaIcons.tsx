import { HelpCircle, Monitor, Smartphone, Tablet, Wifi, Signal, Globe, AppWindow } from 'lucide-react'
import { Tooltip } from './Tooltip'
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
  const validIso = /^[a-z]{2}$/.test(lower)
  return (
    <Tooltip content={`${fullName} (${iso})`}>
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

/* ==================== OS SVG ICONS ==================== */
export function OSIcon({ value }: { value?: string | null }) {
  if (isUnknownVal(value)) {
    return <UnknownBadge label="ОС не определена" />
  }
  const raw = String(value).trim()
  const v = raw.toLowerCase()

  let icon: React.ReactNode
  let boxCls = 'bg-[#131926] border-[#243047]'

  if (v.includes('windows')) {
    boxCls = 'bg-[#38BDF8]/10 border-[#38BDF8]/25'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-[#38BDF8]">
        <path d="M3 5.55 10.35 4.5v7.1H3V5.55zm0 12.9 7.35 1.05v-7.05H3v6zm8.25 1.18L21 21v-8.55h-9.75v7.18zm0-15.26v7.23H21V3l-9.75 1.37z" />
      </svg>
    )
  } else if (v.includes('android')) {
    boxCls = 'bg-[#10B981]/10 border-[#10B981]/25'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-[#34D399]">
        <path d="M17.6 9.48l1.84-3.18a.48.48 0 0 0-.17-.65.48.48 0 0 0-.65.17l-1.86 3.22a11.4 11.4 0 0 0-9.52 0L5.38 5.82a.48.48 0 0 0-.65-.17.48.48 0 0 0-.17.65L6.4 9.48A10.77 10.77 0 0 0 1 18.5h22a10.77 10.77 0 0 0-5.4-9.02zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
      </svg>
    )
  } else if (v.includes('ios') || v.includes('mac') || v.includes('iphone') || v.includes('ipad')) {
    const isIOS = v.includes('ios') || v.includes('iphone') || v.includes('ipad')
    boxCls = isIOS ? 'bg-slate-200/10 border-slate-400/30' : 'bg-slate-300/10 border-slate-400/25'
    icon = (
      <svg viewBox="0 0 24 24" className={`w-3.5 h-3.5 ${isIOS ? 'fill-white' : 'fill-slate-300'}`}>
        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.33c.67-.81 1.12-1.94 1-3.08-.96.04-2.13.64-2.82 1.45-.61.7-.115 1.85-1 2.97 1.07.08 2.16-.54 2.82-1.34z" />
      </svg>
    )
  } else if (v.includes('linux') || v.includes('ubuntu')) {
    boxCls = 'bg-[#F59E0B]/10 border-[#F59E0B]/25'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-[#FBBF24]">
        <path d="M12 2a4 4 0 0 0-4 4v2.6C6.4 10.3 5 13 5 15.8c0 2.7 1.8 4.2 3.8 4.7.4.9 1.6 1.5 3.2 1.5s2.8-.6 3.2-1.5c2-.5 3.8-2 3.8-4.7 0-2.8-1.4-5.5-3-7.2V6a4 4 0 0 0-4-4zm-1.5 4.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm3 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2zM12 9.5c1.2 0 2.2.5 2.2 1.1S13.2 11.7 12 11.7s-2.2-.5-2.2-1.1.9-1.1 2.2-1.1z" />
      </svg>
    )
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

/* ==================== BROWSER SVG ICONS ==================== */
export function BrowserIcon({ value }: { value?: string | null }) {
  if (isUnknownVal(value)) {
    return <UnknownBadge label="Браузер не определён" />
  }
  const raw = String(value).trim()
  const v = raw.toLowerCase()

  let icon: React.ReactNode
  let boxCls = 'bg-[#131926] border-[#243047]'

  if (v.includes('chrome')) {
    boxCls = 'bg-[#3B82F6]/10 border-[#3B82F6]/25'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5">
        <circle cx="12" cy="12" r="9.5" fill="none" stroke="#60A5FA" strokeWidth="2" />
        <circle cx="12" cy="12" r="3.6" fill="#3B82F6" />
        <path d="M12 8.4h8.6M8.9 13.8 4.6 6.4M15.1 13.8l-4.3 7.4" stroke="#34D399" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    )
  } else if (v.includes('safari')) {
    boxCls = 'bg-[#0EA5E9]/10 border-[#0EA5E9]/25'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5">
        <circle cx="12" cy="12" r="9.5" fill="none" stroke="#38BDF8" strokeWidth="1.9" />
        <polygon points="16.2,7.8 13.4,13.4 7.8,16.2 10.6,10.6" fill="#FB7185" />
        <circle cx="12" cy="12" r="1.2" fill="#FFFFFF" />
      </svg>
    )
  } else if (v.includes('firefox')) {
    boxCls = 'bg-[#F97316]/10 border-[#F97316]/25'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5">
        <circle cx="12" cy="12" r="9.5" fill="none" stroke="#FB923C" strokeWidth="2" />
        <path d="M7.5 14.5c1 2.2 3.2 3.5 5.5 3 2.5-.5 4-2.9 3.4-5.4-.4-1.8-1.7-3.1-3.3-3.6.7 1.2.4 2.7-.7 3.4-1.1.7-2.6.4-3.3-.7-.3-.5-.4-1.1-.3-1.7-1.4 1.2-2 3.2-1.3 5z" fill="#F97316" />
      </svg>
    )
  } else if (v.includes('samsung')) {
    boxCls = 'bg-[#818CF8]/12 border-[#818CF8]/30'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5">
        <circle cx="12" cy="12" r="5.5" fill="#818CF8" />
        <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-24 12 12)" fill="none" stroke="#C7D2FE" strokeWidth="1.7" />
      </svg>
    )
  } else if (v.includes('edge')) {
    boxCls = 'bg-[#06B6D4]/10 border-[#06B6D4]/25'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-[#22D3EE]">
        <path d="M12 2.5a9.5 9.5 0 1 0 7.6 15.2c-2.2 1.2-5 1.3-7.3.1-2.5-1.3-3.8-4-3.1-6.7.5-2 2.3-3.4 4.3-3.4 1.6 0 3 .9 3.6 2.3.2.5.7.8 1.2.8h2.6A9.5 9.5 0 0 0 12 2.5z" />
      </svg>
    )
  } else if (v.includes('opera')) {
    boxCls = 'bg-[#F43F5E]/10 border-[#F43F5E]/25'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5">
        <ellipse cx="12" cy="12" rx="8.5" ry="9.5" fill="none" stroke="#FB7185" strokeWidth="3.2" />
      </svg>
    )
  } else if (v.includes('yandex')) {
    boxCls = 'bg-[#EF4444]/10 border-[#EF4444]/25'
    icon = <span className="font-bold text-[11px] text-[#F87171] leading-none">Я</span>
  } else if (v.includes('telegram')) {
    boxCls = 'bg-[#38BDF8]/12 border-[#38BDF8]/30'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-[#38BDF8]">
        <path d="M21.5 4.2 2.8 11.4c-1.2.5-1.2 1.2-.2 1.5l4.8 1.5 11.1-7c.5-.3 1-.1.6.2l-9 8.1-.3 4.9c.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.2-1.8z" />
      </svg>
    )
  } else if (v.includes('instagram')) {
    boxCls = 'bg-[#EC4899]/12 border-[#EC4899]/30'
    icon = (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="#F472B6" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="#F472B6" stroke="none" />
      </svg>
    )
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
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#38BDF8]/12 border border-[#38BDF8]/30">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-[#38BDF8]">
            <path d="M21.5 4.2 2.8 11.4c-1.2.5-1.2 1.2-.2 1.5l4.8 1.5 11.1-7c.5-.3 1-.1.6.2l-9 8.1-.3 4.9c.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.2-1.8z" />
          </svg>
        </span>
      </Tooltip>
    )
  }
  if (v.includes('instagram')) {
    return (
      <Tooltip content={`Instagram (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#EC4899]/12 border border-[#EC4899]/30">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="#F472B6" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle cx="17.5" cy="6.5" r="1" fill="#F472B6" stroke="none" />
          </svg>
        </span>
      </Tooltip>
    )
  }
  if (v.includes('musically') || v.includes('tiktok') || v.includes('trill')) {
    return (
      <Tooltip content={`TikTok (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#F43F5E]/12 border border-[#F43F5E]/30 text-[#FB7185] font-bold text-[11px]">
          TT
        </span>
      </Tooltip>
    )
  }
  if (v.includes('facebook') || v.includes('katana') || v.includes('orca')) {
    return (
      <Tooltip content={`Facebook (${raw})`}>
        <span className="inline-flex items-center justify-center w-6.5 h-6 rounded-md bg-[#3B82F6]/15 border border-[#3B82F6]/35 text-[#60A5FA] font-bold text-[12px]">
          f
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
