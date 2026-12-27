import { formatMoney } from '../lib/utils'

type Entry = { name: string; total: number; count?: number }

export function SpendingBreakdown({ entries, currency }: { entries: Entry[]; currency: string | null }) {
  const total = entries.reduce((sum, entry) => sum + entry.total, 0)
  // Credits can make a category negative, in which case shares would be misleading.
  const showShares = total > 0 && entries.every((entry) => entry.total >= 0)

  return (
    <ul className="spending-breakdown">
      {entries.map((entry) => {
        const share = showShares ? (entry.total / total) * 100 : 0
        return (
          <li key={entry.name}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="font-medium">
                {entry.name}
                {entry.count !== undefined && (
                  <span className="ml-2 text-xs text-slate-500">
                    {entry.count} {entry.count === 1 ? 'bill' : 'bills'}
                  </span>
                )}
              </span>
              <span className="ml-auto font-semibold">{formatMoney(entry.total, currency)}</span>
            </div>
            {showShares && (
              <div className="flex items-center gap-3 text-xs text-slate-600">
                <div className="h-2 flex-1 overflow-hidden rounded-sm bg-slate-100" aria-hidden="true">
                  <div className="h-full bg-slate-900" style={{ width: share + '%' }} />
                </div>
                <span>{share > 0 && share < 0.1 ? '<0.1' : Number(share.toFixed(1))}%</span>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
