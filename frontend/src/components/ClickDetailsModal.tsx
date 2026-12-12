import { useState } from 'react'
import { X, ShieldCheck, ShieldAlert, Copy, Check, Globe, Smartphone, GitBranch, Tag, Ban } from 'lucide-react'
import { api } from '../api/client'

interface ClickDetailsModalProps {
  click: any | null
  onClose: () => void
}

const fmt = (v?: string | null) => (!v || v === '__unknown__' ? 'Неизвестный' : v)

export function ClickDetailsModal({ click, onClose }: ClickDetailsModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [addedBot, setAddedBot] = useState<{ ip?: boolean; ua?: boolean }>({})

  if (!click) return null

  const quickBan = async (kind: 'ip' | 'ua', value: string) => {
    if (!value) return
    try {
      await api.quickAddBotDB(kind, value)
      setAddedBot((prev) => ({ ...prev, [kind]: true }))
    } catch {
      // ignore
    }
  }

  const isAllowed = click.verdict === 'allowed'
  const postbackExample = `${window.location.origin}/postback?subid=${encodeURIComponent(click.id)}&status=sale&payout=35&tid=tx_${click.id}`

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 1500)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#111622] border border-[#2C3752] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#1E2638] bg-[#0D111A]">
          <div className="flex flex-wrap items-center gap-3">
            {isAllowed ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 text-[#10B981] text-[12px] font-semibold">
                <ShieldCheck className="w-4 h-4" />
                Пропущен
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-[#F59E0B] text-[12px] font-semibold">
                <ShieldAlert className="w-4 h-4" />
                {click.verdict === 'bot' ? 'Бот / Клоака' : click.verdict === 'proxy' ? 'Прокси / VPN' : 'Клоака'}
              </span>
            )}

            <div>
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-semibold text-white">Детали клика</span>
                <button
                  type="button"
                  onClick={() => copyText('id', click.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#161C2C] border border-[#2C3752] font-mono text-[12px] text-[#93C5FD] hover:text-white cursor-pointer"
                >
                  <span>{click.id}</span>
                  {copiedKey === 'id' ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
              <div className="text-[11.5px] font-mono text-slate-500 mt-0.5">
                Время: {click.ts ? String(click.ts).replace('T', ' ').replace(/(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, (_, _ms, tz) => (tz === 'Z' ? ' UTC' : ` ${tz}`)) : click.time} · Задержка:{' '}
                <span className="text-[#10B981]">{Number(click.latencyMs ?? 0).toFixed(2)} мс</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-[13px]">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Routing & Verdict */}
            <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#60A5FA] pb-1.5 border-b border-[#1E2638]">
                <GitBranch className="w-3.5 h-3.5" />
                Маршрутизация и вердикт
              </div>
              {[
                ['Кампания', click.campaign || '—'],
                ['Поток', click.stream || '—'],
                ['Причина вердикта', click.verdictReason || '—'],
                ['Назначение', click.destination || '—'],
                ['Домен', click.domain || '—'],
                ['Источник', click.sourceName || '—'],
                [
                  'Конверсия / Доход',
                  Number(click.revenue ?? 0) > 0 || Number(click.conversions ?? 0) > 0
                    ? `${click.conversionStatus === 'lead' ? 'Лид' : 'Продажа'} (+$${Number(click.revenue ?? 0).toFixed(2)})`
                    : 'Нет конверсий ($0.00)',
                ],
                ['Расход клика', `$${Number(click.cost ?? 0).toFixed(3)}`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-3">
                  <span className="text-slate-500 shrink-0">{k}</span>
                  <span className="text-slate-200 font-medium text-right break-all">{v}</span>
                </div>
              ))}
            </div>

            {/* Geo & Network */}
            <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#10B981] pb-1.5 border-b border-[#1E2638]">
                <Globe className="w-3.5 h-3.5" />
                Сеть и Гео (GeoLite2)
              </div>
              {[
                ['IP-адрес', click.ip || '—'],
                ['Страна', fmt(click.country)],
                ['Регион', fmt(click.region)],
                ['Город', fmt(click.city)],
                ['ISP / Провайдер', fmt(click.isp)],
                ['Мобильный оператор', fmt(click.mobileOperator)],
                ['Тип соединения', fmt(click.connectionType)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-3">
                  <span className="text-slate-500 shrink-0">{k}</span>
                  <span className="text-slate-200 font-medium font-mono text-right break-all">{v}</span>
                </div>
              ))}
            </div>

            {/* Device & Browser */}
            <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#A78BFA] pb-1.5 border-b border-[#1E2638]">
                <Smartphone className="w-3.5 h-3.5" />
                Устройство и браузер
              </div>
              {[
                ['Тип устройства', fmt(click.device)],
                ['Модель устройства', fmt(click.deviceModel)],
                ['Операционная система', fmt(click.os)],
                ['Браузер', fmt(click.browser)],
                ['Язык браузера', fmt(click.language)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-3">
                  <span className="text-slate-500 shrink-0">{k}</span>
                  <span className="text-slate-200 font-medium text-right break-all">{v}</span>
                </div>
              ))}
            </div>

            {/* Tracking Parameters */}
            <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#F59E0B] pb-1.5 border-b border-[#1E2638]">
                <Tag className="w-3.5 h-3.5" />
                Параметры и Sub ID
              </div>
              {[
                ['Sub ID 1', click.subId1 || '—'],
                ['Sub ID 2', click.subId2 || '—'],
                ['Sub ID 3', click.subId3 || '—'],
                ['Sub ID 4', click.subId4 || '—'],
                ['Sub ID 5', click.subId5 || '—'],
                ['Keyword', click.keyword || '—'],
                ['Site / Площадка', click.site || '—'],
                ['X-Requested-With', click.xRequestedWith || '(пусто)'],
                ['Referer', click.referer || '(пусто)'],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-3">
                  <span className="text-slate-500 shrink-0">{k}</span>
                  <span className="text-slate-200 font-mono text-[12px] text-right break-all">{v}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Full User-Agent + 1-click BotDB Actions */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] text-slate-400 font-medium">User-Agent</span>
              <div className="flex flex-wrap items-center gap-2">
                {click.ip && (
                  <button
                    type="button"
                    disabled={addedBot.ip}
                    onClick={() => quickBan('ip', click.ip)}
                    className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11.5px] font-medium leading-none cursor-pointer transition-colors ${
                      addedBot.ip
                        ? 'bg-[#10B981]/12 border-[#10B981]/30 text-[#34D399]'
                        : 'bg-[#1A1219] border-[#9F1239]/50 hover:border-[#F43F5E]/60 text-[#F1D5DC]'
                    }`}
                  >
                    {addedBot.ip ? <Check className="w-3 h-3" /> : <Ban className="w-3 h-3 text-[#FB7185]" />}
                    <span>{addedBot.ip ? 'IP в базе ботов' : '+ IP в базу ботов'}</span>
                  </button>
                )}
                {click.userAgent && (
                  <button
                    type="button"
                    disabled={addedBot.ua}
                    onClick={() => quickBan('ua', click.userAgent)}
                    className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11.5px] font-medium leading-none cursor-pointer transition-colors ${
                      addedBot.ua
                        ? 'bg-[#10B981]/12 border-[#10B981]/30 text-[#34D399]'
                        : 'bg-[#1A1219] border-[#9F1239]/50 hover:border-[#F43F5E]/60 text-[#F1D5DC]'
                    }`}
                  >
                    {addedBot.ua ? <Check className="w-3 h-3" /> : <Ban className="w-3 h-3 text-[#FB7185]" />}
                    <span>{addedBot.ua ? 'UA в базе ботов' : '+ UA в базу ботов'}</span>
                  </button>
                )}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#0A0D14] border border-[#1E2638] font-mono text-[12px] text-slate-300 break-all">
              {click.userAgent || '(пусто)'}
            </div>
          </div>

          {/* Quick Test Postback URL */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-slate-400 font-medium">
                Тестовый S2S Postback для этого клика
              </span>
              <button
                type="button"
                onClick={() => copyText('pb', postbackExample)}
                className="inline-flex items-center gap-1 text-[11.5px] text-[#60A5FA] hover:text-white cursor-pointer"
              >
                {copiedKey === 'pb' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'pb' ? 'Скопировано' : 'Копировать'}</span>
              </button>
            </div>
            <div className="p-3 rounded-xl bg-[#0A0D14] border border-[#1E2638] font-mono text-[11.5px] text-[#93C5FD] break-all">
              {postbackExample}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
