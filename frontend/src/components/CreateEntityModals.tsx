import { useEffect, useState } from 'react'
import { X, Upload } from 'lucide-react'
import { CustomSelect } from './ui/CustomSelect'
import { NumberInput } from './ui/NumberInput'

interface ModalShellProps {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
}

function ModalShell({ open, title, onClose, children }: ModalShellProps) {
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#111622] border border-[#2C3752] rounded-2xl shadow-2xl overflow-visible"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1E2638] rounded-t-2xl">
          <h3 className="text-[15px] font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-visible">{children}</div>
      </div>
    </div>
  )
}

export function CreateCampaignModal({
  open,
  domains,
  sources,
  onClose,
  onSubmit,
}: {
  open: boolean
  domains: string[]
  sources: string[]
  onClose: () => void
  onSubmit: (data: { name: string; groupName: string; alias: string; domain: string; source: string; costValue: number }) => void
}) {
  const domainOpts = Array.from(new Set([window.location.host || 'localhost', ...domains]))
  const sourceOpts = Array.from(new Set([...sources, 'Facebook Ads', 'Google Ads', 'TikTok Ads', 'Прямой трафик']))

  const [name, setName] = useState('')
  const [groupName, setGroupName] = useState('Общие')
  const [alias, setAlias] = useState('')
  const [domain, setDomain] = useState(domainOpts[0])
  const [source, setSource] = useState(sourceOpts[0])
  const [costValue, setCostValue] = useState('0.08')

  const sanitizeAlias = (v: string) => v.toLowerCase().replace(/[^a-z0-9_-]+/g, '')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const cleanAlias =
      sanitizeAlias(alias) ||
      sanitizeAlias(name) ||
      Math.random().toString(36).slice(2, 8)
    onSubmit({
      name: name.trim(),
      groupName: groupName.trim() || 'Общие',
      alias: cleanAlias,
      domain,
      source,
      costValue: parseFloat(costValue) || 0,
    })
    setName('')
    setAlias('')
    onClose()
  }

  return (
    <ModalShell open={open} title="Новая кампания" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-slate-400">Название кампании</label>
            <input
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например: US_Nutra_FB_02"
              className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-slate-400">Группа</label>
            <input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Общие, Nutra, Crypto..."
              className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-slate-400">Алиас ссылки</label>
            <input
              value={alias}
              onChange={(e) => setAlias(sanitizeAlias(e.target.value))}
              spellCheck={false}
              autoComplete="off"
              placeholder="us-nutra-02 (латиница)"
              className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-slate-400">CPC</label>
            <NumberInput
              value={Number(costValue) || 0}
              onChange={(val) => setCostValue(String(val))}
              min={0}
              step={0.01}
              prefix="$"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-slate-400">Домен</label>
            <CustomSelect
              value={domain}
              options={domainOpts.map((d) => ({ value: d, label: d }))}
              onChange={setDomain}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-slate-400">Источник трафика</label>
            <CustomSelect
              value={source}
              options={sourceOpts.map((s) => ({ value: s, label: s }))}
              onChange={setSource}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-300 hover:text-white cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="submit"
            className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium cursor-pointer"
          >
            Создать
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

export function UploadLandingModal({
  open,
  initialData,
  onClose,
  onSubmit,
}: {
  open: boolean
  initialData?: { id: string; name: string; group: string; type: string; url?: string } | null
  onClose: () => void
  onSubmit: (data: { name: string; group: string; type: string; url: string; file: File | null }) => void
}) {
  const isEdit = Boolean(initialData)
  const [name, setName] = useState('')
  const [group, setGroup] = useState('Общие')
  const [type, setType] = useState('Локальный ZIP')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<File | null>(null)

  useEffect(() => {
    if (!open) return
    if (initialData) {
      setName(initialData.name || '')
      setGroup(initialData.group || 'Общие')
      setType(initialData.type || 'Локальный ZIP')
      setUrl(initialData.url || '')
      setFile(null)
    } else {
      setName('')
      setGroup('Общие')
      setType('Локальный ZIP')
      setUrl('')
      setFile(null)
    }
  }, [open, initialData])

  const isUrlMode = type === 'Внешний URL'

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    if (isUrlMode && !url.trim()) return
    if (!isUrlMode && !isEdit && !file) return
    onSubmit({ name: name.trim(), group, type, url: url.trim(), file: isUrlMode ? null : file })
    onClose()
  }

  return (
    <ModalShell
      open={open}
      title={isEdit ? `Редактировать лендинг — ${initialData?.name}` : 'Добавить лендинг'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
        <div className="space-y-1.5">
          <label className="text-slate-400">Название лендинга</label>
          <input
            autoFocus
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Keto_Story_V4"
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-slate-400">Группа</label>
            <input
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-slate-400">Тип лендинга</label>
            <CustomSelect
              value={type}
              options={[
                { value: 'Локальный ZIP', label: 'Локальный ZIP (Black)' },
                { value: 'Локальный ZIP (White)', label: 'White Page (ZIP)' },
                { value: 'Внешний URL', label: 'Внешний URL (Редирект)' },
              ]}
              onChange={setType}
            />
          </div>
        </div>
        {isUrlMode ? (
          <div className="space-y-1.5">
            <label className="text-slate-400">URL лендинга</label>
            <input
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              spellCheck={false}
              placeholder="https://preland.example.com/?subid={subid}"
              className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
            />
          </div>
        ) : (
          <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border border-dashed border-[#2C3752] hover:border-[#3B82F6]/60 bg-[#0D121D] cursor-pointer">
            <Upload className="w-5 h-5 text-[#60A5FA]" />
            <span className="text-slate-300 text-[12.5px]">
              {file
                ? `${file.name} (${(file.size / 1024).toFixed(0)} КБ)`
                : isEdit
                  ? 'Заменить .zip архив (необязательно)'
                  : 'Выберите .zip архив с index.html'}
            </span>
            <input
              type="file"
              accept=".zip"
              required={!isEdit}
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-300 cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={!name.trim() || (isUrlMode ? !url.trim() : !isEdit && !file)}
            className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 text-white font-medium cursor-pointer"
          >
            {isEdit ? 'Сохранить' : isUrlMode ? 'Добавить' : 'Загрузить'}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

export function CreateOfferModal({
  open,
  initialData,
  networks,
  onClose,
  onSubmit,
}: {
  open: boolean
  initialData?: {
    id: string
    name: string
    networkId?: string | null
    url: string
    country: string
    payout: number
    dailyCap: number
  } | null
  networks: { id: string; name: string }[]
  onClose: () => void
  onSubmit: (data: { name: string; networkId: string | null; url: string; country: string; payout: number; dailyCap: number }) => void
}) {
  const isEdit = Boolean(initialData)
  const [name, setName] = useState('')
  const [networkId, setNetworkId] = useState('')
  const [url, setUrl] = useState('')
  const [country, setCountry] = useState('US')
  const [payout, setPayout] = useState('35')
  const [dailyCap, setDailyCap] = useState('0')

  useEffect(() => {
    if (!open) return
    if (initialData) {
      setName(initialData.name || '')
      setNetworkId(initialData.networkId || '')
      setUrl(initialData.url || '')
      setCountry(initialData.country || '')
      setPayout(String(initialData.payout ?? 0))
      setDailyCap(String(initialData.dailyCap ?? 0))
    } else {
      setName('')
      setNetworkId('')
      setUrl('')
      setCountry('US')
      setPayout('35')
      setDailyCap('0')
    }
  }, [open, initialData])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !url.trim()) return
    onSubmit({
      name: name.trim(),
      networkId: networkId || null,
      url: url.trim(),
      country: country.trim().toUpperCase(),
      payout: parseFloat(payout) || 0,
      dailyCap: parseInt(dailyCap, 10) || 0,
    })
    onClose()
  }

  return (
    <ModalShell open={open} title={isEdit ? `Редактировать оффер — ${initialData?.name}` : 'Новый оффер'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
        <div className="space-y-1.5">
          <label className="text-slate-400">Название оффера</label>
          <input
            autoFocus
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="KetoDrops US — CPA $42"
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-slate-400">URL оффера (с макросом {'{subid}'})</label>
          <input
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://partner.com/offer?sub1={subid}"
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-slate-400">Партнёрская сеть</label>
            <CustomSelect
              value={networkId}
              options={[
                { value: '', label: 'Без партнёрки (прямой)' },
                ...networks.map((n) => ({ value: n.id, label: n.name })),
              ]}
              onChange={setNetworkId}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-slate-400">Гео</label>
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="US, CA"
              className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-slate-400">Выплата</label>
            <NumberInput
              value={Number(payout) || 0}
              onChange={(val) => setPayout(String(val))}
              min={0}
              step={1}
              prefix="$"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-slate-400">Дневной кап (0 = безлимит)</label>
            <NumberInput
              value={Number(dailyCap) || 0}
              onChange={(val) => setDailyCap(String(val))}
              min={0}
              step={10}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-300 cursor-pointer">
            Отмена
          </button>
          <button type="submit" className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium cursor-pointer">
            Сохранить
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

export function CreateNetworkModal({
  open,
  initialData,
  onClose,
  onSubmit,
}: {
  open: boolean
  initialData?: { id: string; name: string; postback: string; offerParams: string } | null
  onClose: () => void
  onSubmit: (data: { name: string; postback: string; offerParams: string }) => void
}) {
  const isEdit = Boolean(initialData)
  const defaultPb = `${window.location.origin}/postback?subid={sub1}&status={status}&payout={payout}&tid={tid}`
  const [name, setName] = useState('')
  const [postback, setPostback] = useState(defaultPb)
  const [offerParams, setOfferParams] = useState('sub1={subid}')

  useEffect(() => {
    if (!open) return
    if (initialData) {
      setName(initialData.name || '')
      setPostback(initialData.postback || defaultPb)
      setOfferParams(initialData.offerParams || '')
    } else {
      setName('')
      setPostback(defaultPb)
      setOfferParams('sub1={subid}')
    }
  }, [open, initialData])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    onSubmit({ name: name.trim(), postback: postback.trim(), offerParams: offerParams.trim() })
    onClose()
  }

  return (
    <ModalShell
      open={open}
      title={isEdit ? `Редактировать партнёрку — ${initialData?.name}` : 'Новая партнёрская сеть'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
        <div className="space-y-1.5">
          <label className="text-slate-400">Название партнёрки</label>
          <input
            autoFocus
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Dr.Cash, AdCombo, LeadBit..."
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-slate-400">S2S Postback URL (скопируйте в кабинет партнёрки)</label>
          <input
            value={postback}
            onChange={(e) => setPostback(e.target.value)}
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-white focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-slate-400">Параметры оффера по умолчанию</label>
          <input
            value={offerParams}
            onChange={(e) => setOfferParams(e.target.value)}
            placeholder="sub1={subid}"
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-300 cursor-pointer">
            Отмена
          </button>
          <button type="submit" className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium cursor-pointer">
            {isEdit ? 'Сохранить' : 'Добавить'}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

export function CreateSourceModal({
  open,
  initialData,
  onClose,
  onSubmit,
}: {
  open: boolean
  initialData?: { id: string; name: string; s2s: string; params: string } | null
  onClose: () => void
  onSubmit: (data: { name: string; s2s: string; params: string }) => void
}) {
  const isEdit = Boolean(initialData)
  const [name, setName] = useState('')
  const [s2s, setS2s] = useState('')
  const [params, setParams] = useState('sub_id_1={ad_id}&sub_id_2={adset_id}')

  useEffect(() => {
    if (!open) return
    if (initialData) {
      setName(initialData.name || '')
      setS2s(initialData.s2s || '')
      setParams(initialData.params || '')
    } else {
      setName('')
      setS2s('')
      setParams('sub_id_1={ad_id}&sub_id_2={adset_id}')
    }
  }, [open, initialData])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    onSubmit({ name: name.trim(), s2s: s2s.trim(), params: params.trim() })
    onClose()
  }

  return (
    <ModalShell
      open={open}
      title={isEdit ? `Редактировать источник — ${initialData?.name}` : 'Новый источник трафика'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
        <div className="space-y-1.5">
          <label className="text-slate-400">Название источника</label>
          <input
            autoFocus
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Facebook Ads, TikTok Ads, Google Ads..."
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-slate-400">Исходящий S2S Postback URL (опционально)</label>
          <input
            value={s2s}
            onChange={(e) => setS2s(e.target.value)}
            placeholder="https://source-network.com/pb?cid={subid}&payout={payout}"
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-white focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-slate-400">Параметры трекинга</label>
          <input
            value={params}
            onChange={(e) => setParams(e.target.value)}
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-white focus:outline-none"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-300 cursor-pointer">
            Отмена
          </button>
          <button type="submit" className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium cursor-pointer">
            {isEdit ? 'Сохранить' : 'Добавить'}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

export function CreateDomainModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  onSubmit: (domain: string) => Promise<boolean> | boolean | void
}) {
  const [domain, setDomain] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
    if (!clean || submitting) return
    setSubmitting(true)
    try {
      const ok = await onSubmit(clean)
      if (ok !== false) {
        setDomain('')
        onClose()
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalShell open={open} title="Припарковать домен (Caddy Auto-SSL)" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
        <div className="space-y-1.5">
          <label className="text-slate-400">Доменное имя</label>
          <input
            autoFocus
            required
            disabled={submitting}
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="trk.my-domain.com"
            className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none disabled:opacity-60"
          />
          <p className="text-[11.5px] text-slate-500">
            Направьте A-запись домена на IP этого сервера — Caddy выпустит SSL-сертификат автоматически при первом заходе.
          </p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-300 cursor-pointer">
            Отмена
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 text-white font-medium cursor-pointer"
          >
            {submitting ? 'Добавление...' : 'Припарковать'}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}
