import {useEffect,useState} from 'react'
import {Link} from 'react-router'
import {AlertTriangle,ArrowRight,CheckCircle2,FileText,Loader2,Sparkles,TrendingUp,UploadCloud,Wallet} from 'lucide-react'
import {Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {api,apiError} from '../lib/api'
import type {BillListItem,Insights} from '../lib/types'
import {BILL_TYPE_LABELS,cn,formatDate,formatMoney,formatMonth,SEVERITY_STYLES} from '../lib/utils'
import {Select} from '../components/ui/input'
import {SpendingBreakdown} from '../components/SpendingBreakdown'
import {Badge} from '../components/ui/badge'
import {Button} from '../components/ui/button'
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from '../components/ui/card'

export function Dashboard(){
  const [insights,setInsights]=useState<Insights|null>(null)
  const [bills,setBills]=useState<BillListItem[]>([])
  const [loading,setLoading]=useState(true)
  const [loadingDemo,setLoadingDemo]=useState(false)
  const [error,setError]=useState<string|null>(null)

  const load=async(scope?:string,selectedCurrency?:string)=>{
    setLoading(true)
    setError(null)
    try{
      const [ins,list]=await Promise.all([api.insights({scope,currency:selectedCurrency}),api.listBills()])
      setInsights(ins)
      setBills(list.filter(b=>b.extractionStatus!=='unreadable'))
    }catch(err){
      setError(apiError(err))
    }finally{
      setLoading(false)
    }
  }

  useEffect(()=>{void load()},[])

  const handleDemo=async()=>{
    setLoadingDemo(true)
    setError(null)
    try{
      await api.loadDemo()
      await load()
    }catch(err){
      setError(apiError(err))
    }finally{
      setLoadingDemo(false)
    }
  }

  if(loading){
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin"/>
        Loading dashboard…
      </div>
    )
  }

  const currency=insights?.primaryCurrency??null
  const visible=bills.filter(b=>b.demo===insights?.demo&&b.currency===currency)
  const hasBoth=bills.some(b=>b.demo)&&bills.some(b=>!b.demo)
  const example=visible.find(b=>b.demo&&b.analysis.summary.previousId)
  const months=insights?.monthly??[]
  const categories=insights?.byType??[]
  const latestMonth=months.at(-1)
  const excluded=insights?insights.totalBills-insights.includedBills:0

  return (
    <div className="dashboard workspace-page space-y-6">
      <div className="page-intro flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="page-kicker">Overview</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">Track your spending and review charges that need a closer look.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {bills.length>0&&<Button asChild variant="primary">
            <Link to="/upload">
              <UploadCloud className="h-4 w-4"/>
              Upload Bill
            </Link>
          </Button>}
        </div>
      </div>

      {insights&&bills.length>0&&(
        <div className="data-scope workspace-toolbar flex flex-wrap items-center gap-3">
          {hasBoth?(
            <Select aria-label="Dashboard data" className="w-44" value={insights.demo?'demo':'personal'} onChange={e=>void load(e.target.value)}>
              <option value="personal">My bills</option>
              <option value="demo">Demo data</option>
            </Select>
          ):insights.demo&&<Badge variant="warning">Demo data</Badge>}
          {insights.currencies.length>1&&(
            <Select aria-label="Currency" className="w-36" value={currency??'unknown'} onChange={e=>void load(insights.demo?'demo':'personal',e.target.value)}>
              {insights.currencies.map(c=><option key={c}>{c}</option>)}
            </Select>
          )}
          {months.length>0&&<span className="text-sm text-slate-600">{formatMonth(months[0].month)}{months.length>1&&` – ${formatMonth(months[months.length-1].month)}`}</span>}
          {example&&<Link className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline sm:ml-auto" to={`/bills/${example.id}`}>Explore the electricity example <ArrowRight className="size-4"/></Link>}
        </div>
      )}
      {error&&(
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {error&&!insights?<Button variant="outline" onClick={()=>void load()}>Retry</Button>:bills.length===0?(
        <Card className="border-dashed py-12 text-center">
          <CardContent className="mx-auto max-w-md space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <FileText className="h-6 w-6"/>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">No bills analyzed yet</h2>
              <p className="mt-1 text-sm text-slate-500">
                Upload a PDF or image bill, paste raw statement text, or load the five sample bills to explore comparisons and anomaly alerts right away.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button asChild variant="primary">
                <Link to="/upload"><UploadCloud className="h-4 w-4"/>Upload Bill</Link>
              </Button>
              <Button variant="outline" onClick={handleDemo} disabled={loadingDemo}>
                {loadingDemo?<Loader2 className="h-4 w-4 animate-spin"/>:<Sparkles className="h-4 w-4 text-indigo-600"/>}
                Load Demo Set
              </Button>
            </div>
          </CardContent>
        </Card>
      ):(
        <>
          {excluded>0&&(
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800" role="status">
              Spending totals and charts exclude {excluded} {excluded===1?'statement':'statements'} with a missing amount or currency.{' '}
              <Link to="/bills" className="font-medium underline">Review in History</Link>
            </p>
          )}
          <div className="metrics dashboard-metrics">
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Total spending</span>
                  <Wallet className="h-4 w-4 text-indigo-600"/>
                </div>
                <div className="mt-2 tabular-nums text-2xl font-bold text-slate-900">
                  {insights?formatMoney(insights.totalSpend,currency):'—'}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {insights?.includedBills
                    ?`Across ${insights.includedBills} ${currency} statement${insights.includedBills===1?'':'s'}`
                    :'No complete totals available'}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Bills analyzed</span>
                  <FileText className="h-4 w-4 text-sky-600"/>
                </div>
                <div className="mt-2 tabular-nums text-2xl font-bold text-slate-900">
                  {insights?.totalBills??0}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {insights?.needsReviewCount
                    ?`${insights.needsReviewCount} awaiting review`
                    :'No pending reviews'}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Flagged items</span>
                  <AlertTriangle className="h-4 w-4 text-amber-500"/>
                </div>
                <div className="mt-2 tabular-nums text-2xl font-bold text-slate-900">
                  {insights?.totalAnomalies??0}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {insights?.severityCounts.High??0} high · {insights?.severityCounts.Medium??0} medium
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Flagged amount</span>
                  <TrendingUp className="h-4 w-4 text-rose-500"/>
                </div>
                <div className="mt-2 tabular-nums text-2xl font-bold text-rose-600">
                  {insights?formatMoney(insights.flaggedAmount,currency):'—'}
                </div>
                <p className="mt-1 text-xs text-slate-500">Amounts may overlap</p>
              </CardContent>
            </Card>
          </div>

          {/* Charts */}
          {months.length>0&&(
          <div className="dashboard-grid grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Monthly spending</CardTitle>
                <CardDescription>
                  {latestMonth&&<strong>{formatMonth(latestMonth.month)} · {formatMoney(latestMonth.total,currency)}</strong>}
                  {' '}Grouped by period end, using upload month when missing.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="sr-only">{months.map(m=><li key={m.month}>{formatMonth(m.month)} · {formatMoney(m.total,currency)}</li>)}</ul>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={(insights?.monthly??[]).map(m=>({...m,label:formatMonth(m.month)}))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false}/>
                      <XAxis dataKey="label" tick={{fontSize:12,fill:'var(--chart-axis)'}} axisLine={false} tickLine={false}/>
                      <YAxis width={62} tick={{fontSize:12,fill:'var(--chart-axis)'}} axisLine={false} tickLine={false}/>
                      <Tooltip
                        formatter={(v)=>formatMoney(Number(v),currency)}
                        contentStyle={{borderRadius:'10px',border:'1px solid var(--line)',fontSize:'12px'}}
                      />
                      <Bar isAnimationActive={false} dataKey="total" name="Total Spend" fill="var(--ink)" radius={[6,6,0,0]} maxBarSize={56}/>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Spending by bill type</CardTitle>
                <CardDescription>Totals for the selected period in {currency}.</CardDescription>
              </CardHeader>
              <CardContent>
                <SpendingBreakdown
                  entries={categories.map(entry=>({...entry,name:BILL_TYPE_LABELS[entry.billType]}))}
                  currency={currency}
                />
              </CardContent>
            </Card>
          </div>
          )}

          {/* Anomalies & Recent bills */}
          <div className="dashboard-grid grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-5 attention-panel">
              <CardHeader>
                <div className="card-heading-row">
                  <div>
                    <CardTitle>Charges to check</CardTitle>
                    <CardDescription>Highest priority findings first.</CardDescription>
                  </div>
                  <span className="section-mark" aria-hidden="true"><AlertTriangle className="h-4 w-4"/></span>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(insights?.recentAnomalies??[]).length===0?(
                  <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-4 text-sm text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0"/>
                    No findings for the selected statements.
                  </div>
                ):(
                  insights?.recentAnomalies.slice(0,5).map(item=>(
                    <Link
                      key={item.id}
                      to={`/bills/${item.billId}?tab=anomalies`}
                      className="finding-row block rounded-lg border border-slate-200 p-3 transition-colors hover:border-slate-300 hover:bg-slate-50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium',SEVERITY_STYLES[item.severity].badge)}>
                          <span className={cn('h-1.5 w-1.5 rounded-full',SEVERITY_STYLES[item.severity].dot)}/>
                          {item.severity}
                        </span>
                        {item.amount!==null&&(
                          <span className="tabular-nums text-xs font-semibold text-slate-900">
                            {formatMoney(item.amount,item.currency)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 text-sm font-medium text-slate-900">{item.title}</div>
                      <div className="mt-0.5 text-xs text-slate-500">{item.provider??'Unknown provider'} · {BILL_TYPE_LABELS[item.billType]}</div>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-7 recent-panel">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent bills</CardTitle>
                  <CardDescription>Select a statement to review its charges.</CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/bills">View all <ArrowRight className="h-3.5 w-3.5"/></Link>
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto" role="region" aria-label="Recent bills" tabIndex={0}>
                  <table className="recent-bills w-full text-left text-sm">
                    <thead className="border-y border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5">Provider</th>
                        <th className="hidden px-3 py-2.5 sm:table-cell">Period end</th>
                        <th className="hidden px-3 py-2.5 sm:table-cell">Findings</th>
                        <th className="px-5 py-2.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visible.slice(0,6).map(b=>(
                        <tr key={b.id} className="transition-colors hover:bg-slate-50">
                          <td className="recent-provider px-5 py-3">
                            <Link to={`/bills/${b.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                              {b.provider??b.originalFilename}
                            </Link>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500">
                              <span>{BILL_TYPE_LABELS[b.billType]}</span>
                              {b.demo&&<Badge variant="warning" className="px-1.5 py-0 text-[10px]">Demo</Badge>}
                            </div>
                            <div className="mt-1 text-xs text-slate-600 sm:hidden">
                              <span className="sr-only">Period end </span>{formatDate(b.billingPeriodEnd)}
                            </div>
                          </td>
                          <td className="hidden px-3 py-3 text-xs text-slate-600 sm:table-cell">{formatDate(b.billingPeriodEnd)}</td>
                          <td className="hidden px-3 py-3 sm:table-cell">
                            {b.anomalies.some(a=>a.severity==='High')
                              ?<Badge variant="danger">{b.anomalies.length} alert{b.anomalies.length===1?'':'s'}</Badge>
                              :b.anomalies.length>0
                                ?<Badge variant="warning">{b.anomalies.length} note{b.anomalies.length===1?'':'s'}</Badge>
                                :<Badge variant="success">Clean</Badge>}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums font-semibold text-slate-900">
                            {formatMoney(b.totalAmount,b.currency)}
                            <div className="mt-1 text-xs font-medium sm:hidden">
                              {b.anomalies.length} {b.anomalies.length===1?'finding':'findings'}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
