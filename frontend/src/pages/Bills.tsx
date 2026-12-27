import {useEffect,useState} from 'react'
import {Link} from 'react-router'
import {GitCompare,Download,FileText,Loader2,Search,Trash2,UploadCloud} from 'lucide-react'
import {api,apiError} from '../lib/api'
import type {BillListItem} from '../lib/types'
import {BILL_TYPE_LABELS,cn,formatDate,formatMoney} from '../lib/utils'
import {Badge} from '../components/ui/badge'
import {Button} from '../components/ui/button'
import {Card} from '../components/ui/card'
import {Input,Select} from '../components/ui/input'

const FILTERS=['all','electricity','internet','mobile','medical','other'] as const

export function Bills(){
  const [bills,setBills]=useState<BillListItem[]>([])
  const [filter,setFilter]=useState<string>('all')
  const [query,setQuery]=useState('')
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState<string|null>(null)

  const [from,setFrom]=useState('')
  const [until,setUntil]=useState('')
  const [order,setOrder]=useState('recent')
  const [reload,setReload]=useState(0)

  useEffect(()=>{
    let active=true
    setError(null)
    setLoading(true)
    api.listBills().then(data=>{if(active)setBills(data)})
      .catch(err=>{if(active)setError(apiError(err))})
      .finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[reload])

  const invalidRange=Boolean(from&&until&&from>until)
  const visible=bills.filter(b=>{
    const end=b.billingPeriodEnd
    return (filter==='all'||b.billType===filter)&&
      (!from||(end&&end>=from))&&(!until||(end&&end<=until))&&
      [b.provider,b.originalFilename,b.billType].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase()))
  }).sort((a,b)=>{
    if(order==='provider')return (a.provider??a.originalFilename).localeCompare(b.provider??b.originalFilename)
    if(order==='findings')return b.anomalies.length-a.anomalies.length
    if(order==='period')return (b.billingPeriodEnd??'').localeCompare(a.billingPeriodEnd??'')
    return order==='oldest'?a.createdAt.localeCompare(b.createdAt):b.createdAt.localeCompare(a.createdAt)
  })
  const clear=()=>{
    setQuery('');setFilter('all');setFrom('');setUntil('');setOrder('recent')
  }

  const handleDelete=async(id:string,label:string)=>{
    if(!window.confirm(`Delete "${label}" permanently?`))return
    try{
      await api.deleteBill(id)
      setBills(prev=>prev.filter(b=>b.id!==id))
    }catch(err){
      setError(apiError(err))
    }
  }

  return (
    <div className="history workspace-page space-y-6">
      <div className="page-intro flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="page-kicker">Your statements</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Bill History</h1>
          <p className="mt-1 text-sm text-slate-500">Find a statement, compare billing periods or download a report.</p>
        </div>
        <Button asChild variant="primary">
          <Link to="/upload"><UploadCloud className="h-4 w-4"/>Upload Bill</Link>
        </Button>
      </div>

      <section aria-label="Filter statements" className="history-tools workspace-toolbar space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(f=>(
            <button
              key={f}
              aria-pressed={filter===f}
              type="button"
              onClick={()=>setFilter(f)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                filter===f
                  ?'border-slate-900 bg-slate-900 text-white'
                  :'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900',
              )}
            >
              {f==='all'?'All Types':BILL_TYPE_LABELS[f]}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
          <Input
            aria-label="Search provider or file"
            value={query}
            onChange={e=>setQuery(e.target.value)}
            placeholder="Search provider or file…"
            className="pl-9"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 items-end min-[440px]:grid-cols-2 gap-3 text-xs font-medium text-slate-700 md:grid-cols-[1fr_1fr_1fr_auto]">
        <label className="min-w-0">Period end from
          <Input className="mt-1 min-w-0" type="date" value={from} max={until||undefined} onChange={e=>setFrom(e.target.value)}/>
        </label>
        <label className="min-w-0">Period end through
          <Input className="mt-1 min-w-0" type="date" value={until} min={from||undefined} onChange={e=>setUntil(e.target.value)}/>
        </label>
        <label>Sort by
          <Select className="mt-1" value={order} onChange={e=>setOrder(e.target.value)}>
            <option value="recent">Newest upload</option>
            <option value="oldest">Oldest upload</option>
            <option value="period">Latest period</option>
            <option value="provider">Provider A–Z</option>
            <option value="findings">Most findings</option>
          </Select>
        </label>
        <Button variant="outline" onClick={clear}>Clear filters</Button>
      </div>
      </section>
      {invalidRange?<p role="alert" className="text-sm text-rose-700">Choose an end date on or after the start date.</p>:
        !loading&&<p role="status" className="text-xs text-slate-600">Showing {visible.length} of {bills.length} statements{(from||until)&&' with known period ends'}</p>}
      {error&&<div role="alert" className="text-sm text-rose-700">{error} <Button variant="outline" onClick={()=>setReload(reload+1)}>Retry</Button></div>}

      <Card className="history-table overflow-hidden">
        {loading?(
          <div className="flex items-center justify-center py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin"/>Loading bills…
          </div>
        ):visible.length===0?(
          <div className="py-16 text-center">
            <FileText className="mx-auto mb-3 h-8 w-8 text-slate-300"/>
            <div className="text-sm font-medium text-slate-900">No matching bills found</div>
            <p className="mt-1 text-xs text-slate-500">Try clearing your filters or analyze a new statement.</p>
          </div>
        ):(
          <div className="overflow-x-auto" role="region" aria-label="Statement history" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Statement</th>
                  <th className="px-3 py-3 text-right">Total</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Period End</th>
                  <th className="px-3 py-3">Due Date</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Findings</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map(b=>(
                  b.extractionStatus==='unreadable'?(
                    <tr key={b.id}>
                      <td className="px-5 py-4">
                        <p className="max-w-[200px] truncate font-semibold">{b.originalFilename}</p>
                        <Badge variant="warning">Unreadable</Badge>
                      </td>
                      <td colSpan={6} className="px-3 py-4 text-sm text-slate-700">{b.extractionWarnings[0]}</td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1">
                          <Button asChild variant="outline" size="sm"><Link to="/upload">Upload again</Link></Button>
                          <Button variant="ghost" size="icon" onClick={()=>handleDelete(b.id,b.originalFilename)}
                            aria-label={`Delete ${b.originalFilename}`}><Trash2 className="size-4"/></Button>
                        </div>
                      </td>
                    </tr>
                  ):<tr key={b.id} className="transition-colors hover:bg-slate-50/80">
                    <td className="px-5 py-4">
                      <Link to={`/bills/${b.id}`} className="font-semibold text-slate-900 hover:text-indigo-600">
                        {b.provider??b.originalFilename}
                      </Link>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="max-w-[200px] truncate">{b.originalFilename}</span>
                        {b.demo&&<Badge variant="warning" className="px-1.5 py-0 text-[10px]">Demo</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-right tabular-nums font-semibold text-slate-900">
                      {formatMoney(b.totalAmount,b.currency)}
                    </td>
                    <td className="px-3 py-3.5 text-xs text-slate-600">{BILL_TYPE_LABELS[b.billType]}</td>
                    <td className="px-3 py-3.5 text-xs text-slate-600">{formatDate(b.billingPeriodEnd)}</td>
                    <td className="px-3 py-3.5 text-xs text-slate-600">{formatDate(b.dueDate)}</td>
                    <td className="px-3 py-3.5">
                      {b.extractionStatus==='verified'
                        ?<Badge variant="success">Verified</Badge>
                        :<Badge variant="warning">Review</Badge>}
                    </td>
                    <td className="px-3 py-3.5">
                      {b.anomalies.some(a=>a.severity==='High')
                        ?<Badge variant="danger">{b.anomalies.length} alert{b.anomalies.length===1?'':'s'}</Badge>
                        :b.anomalies.length>0
                          ?<Badge variant="warning">{b.anomalies.length} note{b.anomalies.length===1?'':'s'}</Badge>
                          :<Badge variant="success">Clean</Badge>}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1">
                        <Button asChild variant="ghost" size="icon">
                          <Link to={`/bills/${b.id}?tab=compare`} aria-label={`Compare ${b.originalFilename}`} title="Compare bills"><GitCompare className="size-4"/></Link>
                        </Button>
                        <Button asChild variant="ghost" size="icon" title="Download PDF Report">
                          <a href={api.reportUrl(b.id)} download aria-label={`Download report for ${b.originalFilename}`}><Download className="h-4 w-4"/></a>
                        </Button>
                        <Button variant="ghost" size="icon" onClick={()=>handleDelete(b.id,b.provider??b.originalFilename)} title="Delete bill" aria-label={`Delete ${b.originalFilename}`}>
                          <Trash2 className="h-4 w-4 text-slate-400 hover:text-rose-600"/>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
