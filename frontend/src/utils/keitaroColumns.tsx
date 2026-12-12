import type { ColumnDef } from '../components/ui/ColumnsSelectorModal'

export const KEITARO_STAT_COLUMNS: ColumnDef[] = [
  { id: 'clicks', label: 'Клики', align: 'right' },
  { id: 'unique', label: 'Уники (кампания)', align: 'right' },
  { id: 'unique_pct', label: 'Уники %', align: 'right' },
  { id: 'bots', label: 'Боты', align: 'right' },
  { id: 'bots_pct', label: 'Боты %', align: 'right' },
  { id: 'proxies', label: 'Прокси / VPN', align: 'right' },
  { id: 'empty_referrers', label: 'Пустые рефереры', align: 'right' },
  { id: 'lp_views', label: 'LP просмотры', align: 'right' },
  { id: 'lp_clicks', label: 'LP клики', align: 'right' },
  { id: 'lp_ctr', label: 'LP CTR', align: 'right' },
  { id: 'conversions', label: 'Конверсии', align: 'right' },
  { id: 'registrations', label: 'Регистрации', align: 'right' },
  { id: 'leads', label: 'Лиды (холд)', align: 'right' },
  { id: 'sales', label: 'Продажи (подтв.)', align: 'right' },
  { id: 'deposits', label: 'Депозиты', align: 'right' },
  { id: 'rejected', label: 'Отклонённые', align: 'right' },
  { id: 'trash', label: 'Треш', align: 'right' },
  { id: 'approve_pct', label: 'Апрув %', align: 'right' },
  { id: 'cr', label: 'CR — Конверсия', align: 'right' },
  { id: 'cr_sales', label: 'CR (продажи)', align: 'right' },
  { id: 'cr_deposits', label: 'CR (депозиты)', align: 'right' },
  { id: 'cr_hold', label: 'CR (холд)', align: 'right' },
  { id: 'cr_regs', label: 'CR (регистрации)', align: 'right' },
  { id: 'cpc', label: 'CPC — Цена клика', align: 'right' },
  { id: 'epc', label: 'EPC (подтв.)', align: 'right' },
  { id: 'uepc', label: 'uEPC (подтв.)', align: 'right' },
  { id: 'epc_all', label: 'EPC (всего)', align: 'right' },
  { id: 'uepc_all', label: 'uEPC (всего)', align: 'right' },
  { id: 'epc_hold', label: 'EPC (холд)', align: 'right' },
  { id: 'cost', label: 'Расход', align: 'right' },
  { id: 'revenue', label: 'Доход (подтв.)', align: 'right' },
  { id: 'revenue_all', label: 'Доход (всего)', align: 'right' },
  { id: 'revenue_hold', label: 'Доход (холд)', align: 'right' },
  { id: 'revenue_rejected', label: 'Доход (отклон.)', align: 'right' },
  { id: 'revenue_trash', label: 'Доход (треш)', align: 'right' },
  { id: 'profit', label: 'Профит (подтв.)', align: 'right' },
  { id: 'profit_all', label: 'Профит (всего)', align: 'right' },
  { id: 'roi', label: 'ROI (подтв.)', align: 'right' },
  { id: 'roi_all', label: 'ROI (всего)', align: 'right' },
]

function fmtInt(n: number) {
  return Math.round(n).toLocaleString('ru-RU')
}

export function renderKeitaroStatCell(colId: string, item: Record<string, any>): React.ReactNode {
  const clicks = Number(item.clicks ?? 0)
  const unique = Number(item.uniqueClicks ?? item.unique ?? 0)
  const bots = Number(item.botsCount ?? item.bots ?? 0)
  const botsPct = Number(item.botsPercent ?? (clicks > 0 ? (bots / clicks) * 100 : 0))
  const proxies = Number(item.proxies ?? 0)
  const emptyRef = Number(item.emptyReferrers ?? 0)
  const lpViews = Number(item.lpViews ?? 0)
  const lpClicks = Number(item.lpClicks ?? 0)
  const lpCtr = Number(item.lpCtr ?? (lpViews > 0 ? (lpClicks / lpViews) * 100 : 0))
  const conversions = Number(item.conversions ?? item.leads ?? 0)
  const regs = Number(item.registrations ?? 0)
  const leads = Number(item.leads ?? 0)
  const sales = Number(item.sales ?? 0)
  const deposits = Number(item.deposits ?? 0)
  const rejected = Number(item.rejected ?? 0)
  const trash = Number(item.trash ?? 0)
  const cost = Number(item.cost ?? 0)
  const revenue = Number(item.revenue ?? 0)
  const revAll = Number(item.revenueAll ?? revenue)
  const revHold = Number(item.revenueHold ?? 0)
  const revRejected = Number(item.revenueRejected ?? 0)
  const revTrash = Number(item.revenueTrash ?? 0)
  const profit = Number(item.profit ?? revenue - cost)
  const profitAll = revAll - cost
  const roi = Number(item.roi ?? (cost > 0 ? (profit / cost) * 100 : 0))
  const roiAll = cost > 0 ? (profitAll / cost) * 100 : 0
  const safeClicks = Math.max(clicks, 1)
  const safeUnique = Math.max(unique, 1)

  switch (colId) {
    case 'clicks':
      return <span className="font-mono tabular-nums text-slate-200">{fmtInt(clicks)}</span>
    case 'unique':
      return <span className="font-mono tabular-nums text-slate-300">{fmtInt(unique)}</span>
    case 'unique_pct':
      return <span className="font-mono tabular-nums text-slate-400">{clicks > 0 ? ((unique / clicks) * 100).toFixed(1) : '0.0'}%</span>
    case 'bots':
      return <span className="font-mono tabular-nums text-[#F59E0B]">{fmtInt(bots)}</span>
    case 'bots_pct':
      return <span className="font-mono tabular-nums text-[#F59E0B]">{botsPct.toFixed(1)}%</span>
    case 'proxies':
      return <span className="font-mono tabular-nums text-slate-400">{fmtInt(proxies)}</span>
    case 'empty_referrers':
      return <span className="font-mono tabular-nums text-slate-400">{fmtInt(emptyRef)}</span>
    case 'lp_views':
      return <span className="font-mono tabular-nums text-slate-300">{fmtInt(lpViews)}</span>
    case 'lp_clicks':
      return <span className="font-mono tabular-nums text-slate-300">{fmtInt(lpClicks)}</span>
    case 'lp_ctr':
      return <span className="font-mono tabular-nums text-[#60A5FA]">{lpCtr.toFixed(1)}%</span>
    case 'conversions':
      return <span className="font-mono tabular-nums text-slate-200">{fmtInt(conversions)}</span>
    case 'registrations':
      return <span className="font-mono tabular-nums text-slate-300">{fmtInt(regs)}</span>
    case 'leads':
      return <span className="font-mono tabular-nums text-slate-300">{fmtInt(leads)}</span>
    case 'sales':
      return <span className="font-mono tabular-nums text-[#10B981]">{fmtInt(sales)}</span>
    case 'deposits':
      return <span className="font-mono tabular-nums text-[#10B981]">{fmtInt(deposits)}</span>
    case 'rejected':
      return <span className="font-mono tabular-nums text-[#F43F5E]">{fmtInt(rejected)}</span>
    case 'trash':
      return <span className="font-mono tabular-nums text-slate-500">{fmtInt(trash)}</span>
    case 'approve_pct':
      return (
        <span className="font-mono tabular-nums text-[#10B981]">
          {sales + rejected > 0 ? `${((sales / (sales + rejected)) * 100).toFixed(1)}%` : '0.0%'}
        </span>
      )
    case 'cr':
      return <span className="font-mono tabular-nums text-slate-300">{clicks > 0 ? ((conversions / clicks) * 100).toFixed(2) : '0.00'}%</span>
    case 'cr_sales':
      return <span className="font-mono tabular-nums text-slate-300">{clicks > 0 ? ((sales / clicks) * 100).toFixed(2) : '0.00'}%</span>
    case 'cr_deposits':
      return <span className="font-mono tabular-nums text-slate-300">{clicks > 0 ? ((deposits / clicks) * 100).toFixed(2) : '0.00'}%</span>
    case 'cr_hold':
      return <span className="font-mono tabular-nums text-slate-400">{clicks > 0 ? ((leads / clicks) * 100).toFixed(2) : '0.00'}%</span>
    case 'cr_regs':
      return <span className="font-mono tabular-nums text-slate-400">{clicks > 0 ? ((regs / clicks) * 100).toFixed(2) : '0.00'}%</span>
    case 'cpc':
      return <span className="font-mono tabular-nums text-slate-400">${(cost / safeClicks).toFixed(3)}</span>
    case 'epc':
      return <span className="font-mono tabular-nums text-slate-300">${(revenue / safeClicks).toFixed(3)}</span>
    case 'uepc':
      return <span className="font-mono tabular-nums text-slate-300">${(revenue / safeUnique).toFixed(3)}</span>
    case 'epc_all':
      return <span className="font-mono tabular-nums text-slate-400">${(revAll / safeClicks).toFixed(3)}</span>
    case 'uepc_all':
      return <span className="font-mono tabular-nums text-slate-400">${(revAll / safeUnique).toFixed(3)}</span>
    case 'epc_hold':
      return <span className="font-mono tabular-nums text-slate-400">${(revHold / safeClicks).toFixed(3)}</span>
    case 'cost':
      return <span className="font-mono tabular-nums text-slate-400">${cost.toFixed(2)}</span>
    case 'revenue':
      return <span className="font-mono tabular-nums text-slate-200">${revenue.toFixed(2)}</span>
    case 'revenue_all':
      return <span className="font-mono tabular-nums text-slate-300">${revAll.toFixed(2)}</span>
    case 'revenue_hold':
      return <span className="font-mono tabular-nums text-slate-400">${revHold.toFixed(2)}</span>
    case 'revenue_rejected':
      return <span className="font-mono tabular-nums text-[#F43F5E]/80">${revRejected.toFixed(2)}</span>
    case 'revenue_trash':
      return <span className="font-mono tabular-nums text-slate-500">${revTrash.toFixed(2)}</span>
    case 'profit':
      return (
        <span className={`font-mono tabular-nums font-medium ${profit >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'}`}>
          {profit >= 0 ? '+' : '-'}${Math.abs(profit).toFixed(2)}
        </span>
      )
    case 'profit_all':
      return (
        <span className={`font-mono tabular-nums ${profitAll >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'}`}>
          {profitAll >= 0 ? '+' : '-'}${Math.abs(profitAll).toFixed(2)}
        </span>
      )
    case 'roi':
      return (
        <span
          className={`inline-flex items-center justify-center min-w-[60px] px-2 py-0.5 rounded-md font-mono text-[12px] font-semibold tabular-nums ${
            roi >= 0
              ? 'bg-[#10B981]/12 text-[#10B981] border border-[#10B981]/20'
              : 'bg-[#F43F5E]/12 text-[#F43F5E] border border-[#F43F5E]/20'
          }`}
        >
          {roi >= 0 ? '+' : ''}
          {roi.toFixed(1)}%
        </span>
      )
    case 'roi_all':
      return (
        <span className={`font-mono tabular-nums text-[12px] ${roiAll >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'}`}>
          {roiAll >= 0 ? '+' : ''}
          {roiAll.toFixed(1)}%
        </span>
      )
    default:
      return '—'
  }
}

export function getKeitaroStatNumeric(colId: string, item: Record<string, any>): number {
  const clicks = Number(item.clicks ?? 0)
  const unique = Number(item.uniqueClicks ?? item.unique ?? 0)
  const bots = Number(item.botsCount ?? item.bots ?? 0)
  const conversions = Number(item.conversions ?? item.leads ?? 0)
  const sales = Number(item.sales ?? 0)
  const deposits = Number(item.deposits ?? 0)
  const rejected = Number(item.rejected ?? 0)
  const cost = Number(item.cost ?? 0)
  const revenue = Number(item.revenue ?? 0)
  const revAll = Number(item.revenueAll ?? revenue)
  const profit = Number(item.profit ?? revenue - cost)
  const safeClicks = Math.max(clicks, 1)
  const safeUnique = Math.max(unique, 1)

  switch (colId) {
    case 'clicks': return clicks
    case 'unique': return unique
    case 'unique_pct': return clicks > 0 ? (unique / clicks) * 100 : 0
    case 'bots': return bots
    case 'bots_pct': return Number(item.botsPercent ?? (clicks > 0 ? (bots / clicks) * 100 : 0))
    case 'proxies': return Number(item.proxies ?? 0)
    case 'empty_referrers': return Number(item.emptyReferrers ?? 0)
    case 'lp_views': return Number(item.lpViews ?? 0)
    case 'lp_clicks': return Number(item.lpClicks ?? 0)
    case 'lp_ctr': return Number(item.lpCtr ?? 0)
    case 'conversions': return conversions
    case 'registrations': return Number(item.registrations ?? 0)
    case 'leads': return Number(item.leads ?? 0)
    case 'sales': return sales
    case 'deposits': return deposits
    case 'rejected': return rejected
    case 'trash': return Number(item.trash ?? 0)
    case 'approve_pct': return sales + rejected > 0 ? (sales / (sales + rejected)) * 100 : 0
    case 'cr': return clicks > 0 ? (conversions / clicks) * 100 : 0
    case 'cr_sales': return clicks > 0 ? (sales / clicks) * 100 : 0
    case 'cr_deposits': return clicks > 0 ? (deposits / clicks) * 100 : 0
    case 'cr_hold': return clicks > 0 ? (Number(item.leads ?? 0) / clicks) * 100 : 0
    case 'cr_regs': return clicks > 0 ? (Number(item.registrations ?? 0) / clicks) * 100 : 0
    case 'cpc': return clicks > 0 ? cost / safeClicks : 0
    case 'epc': return clicks > 0 ? revenue / safeClicks : 0
    case 'uepc': return unique > 0 ? revenue / safeUnique : 0
    case 'epc_all': return clicks > 0 ? revAll / safeClicks : 0
    case 'uepc_all': return unique > 0 ? revAll / safeUnique : 0
    case 'epc_hold': return clicks > 0 ? Number(item.revenueHold ?? 0) / safeClicks : 0
    case 'cost': return cost
    case 'revenue': return revenue
    case 'revenue_all': return revAll
    case 'revenue_hold': return Number(item.revenueHold ?? 0)
    case 'revenue_rejected': return Number(item.revenueRejected ?? 0)
    case 'revenue_trash': return Number(item.revenueTrash ?? 0)
    case 'profit': return profit
    case 'profit_all': return revAll - cost
    case 'roi': return Number(item.roi ?? (cost > 0 ? (profit / cost) * 100 : 0))
    case 'roi_all': return cost > 0 ? ((revAll - cost) / cost) * 100 : 0
    default: return 0
  }
}
