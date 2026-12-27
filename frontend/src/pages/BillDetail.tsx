import {useEffect,useMemo,useState} from 'react'
import {Link,useNavigate,useParams,useSearchParams} from 'react-router'
import {AlertTriangle,ArrowLeft,Bot,Check,CheckCircle2,Copy,Download,Edit3,GitCompare,Loader2,Mail,Plus,RefreshCw,Save,Send,Sparkles,Trash2,User} from 'lucide-react'
import {Bar,BarChart,CartesianGrid,Legend,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {AnswerSources,GroundingMeta,type ChatMessage} from '../components/AnswerSources'
import {useAuth} from '../context/AuthContext'
import {api,apiError} from '../lib/api'
import type {Bill,BillType,ChargeCategory,ChatTurn,ComparisonResponse,DisputeDraft,EditableBillFields} from '../lib/types'
import {BILL_TYPE_LABELS,CATEGORY_LABELS,cn,formatDate,formatMoney,SEVERITY_STYLES} from '../lib/utils'
import {SpendingBreakdown} from '../components/SpendingBreakdown'
import {Badge} from '../components/ui/badge'
import {Button} from '../components/ui/button'
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from '../components/ui/card'
import {Input,Select,Textarea} from '../components/ui/input'

type Tab='breakdown'|'anomalies'|'compare'|'assistant'|'dispute'|'edit'|'raw'

function billToEditable(b:Bill):EditableBillFields{
  return {
    billType:b.billType,
    provider:b.provider,
    customer:{name:b.customer.name,accountNumber:b.customer.accountNumber},
    billingPeriodStart:b.billingPeriodStart,
    billingPeriodEnd:b.billingPeriodEnd,
    dueDate:b.dueDate,
    currency:b.currency,
    totalAmount:b.totalAmount,
    charges:b.charges.map(c=>({
      description:c.description,
      originalDescription:c.originalDescription,
      amount:c.amount,
      category:c.category,
      explanation:c.explanation,
      confidence:c.confidence,
    })),
    extractionWarnings:[],
  }
}

export function BillDetail(){
  const {id}=useParams<{id:string}>()
  return <BillWorkspace key={id} id={id}/>
}

function BillWorkspace({id}:{id:string|undefined}){
  const {config}=useAuth()
  const navigate=useNavigate()
  const [searchParams,setSearchParams]=useSearchParams()
  const initialTab=(searchParams.get('tab') as Tab)||'breakdown'
  const highlightStart=Number.parseInt(searchParams.get('lineStart')||'',10)
  const highlightEnd=Number.parseInt(searchParams.get('lineEnd')||'',10)||highlightStart

  const [bill,setBill]=useState<Bill|null>(null)
  const [comparison,setComparison]=useState<ComparisonResponse|null>(null)
  const [comparing,setComparing]=useState(false)
  const [tab,setTab]=useState<Tab>(['breakdown','anomalies','compare','assistant','dispute','edit','raw'].includes(initialTab)?initialTab:'breakdown')
  const [edit,setEdit]=useState<EditableBillFields|null>(null)
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [reanalyzing,setReanalyzing]=useState(false)
  const [message,setMessage]=useState<string|null>(null)
  const [error,setError]=useState<string|null>(null)

  // AI Chat state
  const [chatMsgs,setChatMsgs]=useState<ChatMessage[]>([])
  const [chatInput,setChatInput]=useState('')
  const [chatBusy,setChatBusy]=useState(false)

  // AI Dispute state
  const [disputeAnomalyId,setDisputeAnomalyId]=useState<string>('')
  const [disputeTone,setDisputeTone]=useState<'polite'|'firm'|'formal'>('polite')
  const [disputeDraft,setDisputeDraft]=useState<DisputeDraft|null>(null)
  const [disputeBusy,setDisputeBusy]=useState(false)
  const [copied,setCopied]=useState(false)

  useEffect(()=>{
    if(!id)return
    let active=true
    setLoading(true)
    setError(null)
    Promise.all([api.getBill(id),api.compareBill(id)]).then(([b,cmp])=>{
      if(!active)return
      setBill(b)
      setEdit(billToEditable(b))
      setComparison(cmp)
    }).catch(err=>{
      if(active){setBill(null);setError(apiError(err))}
    }).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[id])

  const handleBillUpdated=(updated:Bill)=>{
    setBill(updated)
    setEdit(billToEditable(updated))
    void api.compareBill(updated.id).then(setComparison).catch(()=>{})
    setMessage('Approved agent action applied to this bill.')
  }

  const switchTab=(next:Tab)=>{
    setTab(next)
    setMessage(null)
    setSearchParams(next==='breakdown'?{}:{tab:next},{replace:true})
  }

  const categoryBreakdown=useMemo(()=>{
    if(!bill)return []
    const map=new Map<ChargeCategory,number>()
    for(const c of bill.charges){
      if(c.amount===null||c.amount<=0)continue
      map.set(c.category,Math.round(((map.get(c.category)??0)+c.amount)*100)/100)
    }
    return [...map.entries()].map(([category,total])=>({category,name:CATEGORY_LABELS[category],total})).sort((a,b)=>b.total-a.total)
  },[bill])

  const handleSave=async(e:React.FormEvent)=>{
    e.preventDefault()
    if(!bill||!edit)return
    setSaving(true)
    setError(null)
    setMessage(null)
    try{
      const payload:EditableBillFields={
        ...edit,
        provider:edit.provider?.trim()||null,
        currency:edit.currency?.trim().toUpperCase()||null,
        billingPeriodStart:edit.billingPeriodStart||null,
        billingPeriodEnd:edit.billingPeriodEnd||null,
        dueDate:edit.dueDate||null,
        customer:{
          name:edit.customer.name?.trim()||null,
          accountNumber:edit.customer.accountNumber?.trim()||null,
        },
        charges:edit.charges
          .filter(c=>c.description.trim())
          .map(c=>({
            ...c,
            description:c.description.trim(),
            originalDescription:c.originalDescription.trim()||c.description.trim(),
            explanation:c.explanation?.trim()||null,
          })),
        extractionWarnings:[],
      }
      const updated=await api.updateBill(bill.id,payload)
      setBill(updated)
      setEdit(billToEditable(updated))
      const cmp=await api.compareBill(bill.id)
      setComparison(cmp)
      switchTab('breakdown')
      setMessage('Changes saved and anomalies re-evaluated.')
    }catch(err){
      setError(apiError(err))
    }finally{
      setSaving(false)
    }
  }

  const handleReanalyze=async()=>{
    if(!bill)return
    const useAI=Boolean(config?.ai&&!bill.demo)
    const notice=useAI?`Share extracted text and charges with ${config?.host} and replace any edits?`:'Rebuild this analysis from the extracted text? This replaces any edits.'
    if(!window.confirm(notice))return
    setReanalyzing(true)
    setError(null)
    setMessage(null)
    try{
      const updated=await api.reanalyzeBill(bill.id,useAI)
      setBill(updated)
      setEdit(billToEditable(updated))
      setComparison(await api.compareBill(bill.id))
      setMessage('Bill re-analyzed against your latest history.')
    }catch(err){
      setError(apiError(err))
    }finally{
      setReanalyzing(false)
    }
  }

  const handleDelete=async()=>{
    if(!bill)return
    if(!window.confirm(`Delete "${bill.provider??bill.originalFilename}" permanently?`))return
    try{
      await api.deleteBill(bill.id)
      navigate('/bills')
    }catch(err){
      setError(apiError(err))
    }
  }

  const handleCompareChange=async(previousId:string)=>{
    if(!bill||!previousId||comparing)return
    setError(null)
    setComparing(true)
    try{
      setComparison(await api.compareBill(bill.id,previousId))
    }catch(err){
      setError(apiError(err))
    }finally{
      setComparing(false)
    }
  }

  if(loading){
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin"/>Loading statement…
      </div>
    )
  }

  if(!bill){
    return (
      <div className="space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link to="/bills"><ArrowLeft className="h-4 w-4"/>Back to History</Link>
        </Button>
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error??'Bill not found.'}
          <Link className="ml-2 inline-block font-semibold underline" to="/upload">Upload a bill</Link>
        </div>
      </div>
    )
  }

  const tabs:Array<{id:Tab,label:string,count?:number}>=[
    {id:'breakdown',label:'Breakdown',count:bill.charges.length},
    {id:'anomalies',label:'Anomalies',count:bill.anomalies.length},
    {id:'compare',label:'Compare'},
    {id:'assistant',label:'Ask AI'},
    {id:'dispute',label:'Dispute Email'},
    {id:'edit',label:'Review & Edit'},
    {id:'raw',label:'Extracted Text'},
  ]

  const sendBillChat=async(questionText:string)=>{
    const q=questionText.trim()
    if(!q||chatBusy)return
    setError(null)
    const history:ChatTurn[]=chatMsgs.map(m=>({role:m.role,content:m.content}))
    setChatMsgs(prev=>[...prev,{role:'user',content:q}])
    setChatInput('')
    setChatBusy(true)
    try{
      const res=await api.chatBill(bill.id,q,history)
      setChatMsgs(prev=>[...prev,{role:'assistant',content:res.answer,response:res}])
    }catch(err){
      setChatMsgs(previous=>previous.slice(0,-1))
      setChatInput(q)
      setError(apiError(err))
    }finally{
      setChatBusy(false)
    }
  }

  const generateDispute=async(overrideAnomalyId?:string)=>{
    setDisputeBusy(true)
    setError(null)
    setCopied(false)
    const targetId=overrideAnomalyId!==undefined?overrideAnomalyId:disputeAnomalyId
    try{
      const draft=await api.draftDispute(bill.id,{anomalyId:targetId||null,tone:disputeTone})
      setDisputeDraft(draft)
    }catch(err){
      setError(apiError(err))
    }finally{
      setDisputeBusy(false)
    }
  }

  const copyDispute=async()=>{
    if(!disputeDraft)return
    setError(null)
    try{
      await navigator.clipboard.writeText(`Subject: ${disputeDraft.subject}\n\n${disputeDraft.body}`)
      setCopied(true)
      setTimeout(()=>setCopied(false),2000)
    }catch{
      setError('Clipboard access is unavailable. Select and copy the subject and email body below.')
    }
  }

  return (
    <div className="bill-detail workspace-page space-y-6">
      {/* Header */}
      <div className="space-y-4">
        <div className="page-intro flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link to="/bills"><ArrowLeft className="h-4 w-4"/>Back to History</Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleReanalyze} disabled={reanalyzing}>
              <RefreshCw className={cn('h-3.5 w-3.5',reanalyzing&&'animate-spin')}/>
              {config?.ai&&!bill.demo?'Run AI Re-analysis':'Re-analyze'}
            </Button>
            <Button variant="outline" size="sm" onClick={()=>switchTab('edit')}>
              <Edit3 className="h-3.5 w-3.5"/>
              Review &amp; Edit
            </Button>
            <Button asChild variant="primary" size="sm">
              <a href={api.reportUrl(bill.id)} download>
                <Download className="h-3.5 w-3.5"/>
                Download PDF
              </a>
            </Button>
            <Button variant="ghost" size="icon" onClick={handleDelete} title="Delete bill">
              <Trash2 className="h-4 w-4 text-slate-400 hover:text-rose-600"/>
            </Button>
          </div>
        </div>

        <Card className="statement-head statement-hero p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {bill.provider??'Unknown Provider'}
                </h1>
                <Badge variant="indigo">{BILL_TYPE_LABELS[bill.billType]}</Badge>
                {bill.demo&&<Badge variant="warning">Demo Data</Badge>}
                {bill.extractionStatus==='verified'
                  ?<Badge variant="success">Verified</Badge>
                  :bill.extractionStatus==='ai_extracted'
                    ?<Badge variant="indigo">AI Extracted</Badge>
                    :<Badge variant="warning">Needs Review</Badge>}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                <span>File: <strong className="font-medium text-slate-700">{bill.originalFilename}</strong></span>
                {bill.customer.name&&<span>Customer: <strong className="font-medium text-slate-700">{bill.customer.name}</strong></span>}
                {bill.customer.accountNumber&&<span>Account: <strong className="font-medium text-slate-700">{bill.customer.accountNumber.length>4?'•••• '+bill.customer.accountNumber.slice(-4):'••••'}</strong></span>}
                <span>Period: <strong className="font-medium text-slate-700">{bill.billingPeriodStart||bill.billingPeriodEnd?`${formatDate(bill.billingPeriodStart)} – ${formatDate(bill.billingPeriodEnd)}`:'—'}</strong></span>
                <span>Due: <strong className="font-medium text-slate-700">{formatDate(bill.dueDate)}</strong></span>
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs font-medium uppercase tracking-wider text-slate-500">Total Due</div>
              <div className="tabular-nums text-3xl font-bold text-slate-900">
                {formatMoney(bill.totalAmount,bill.currency)}
              </div>
              {comparison?.comparison?.percentChange!==null&&comparison?.comparison?.percentChange!==undefined&&(
                <div className={cn('mt-1 text-xs font-medium',comparison.comparison.percentChange>0?'text-rose-600':comparison.comparison.percentChange<0?'text-emerald-600':'text-slate-500')}>
                  {comparison.comparison.percentChange>0?'↑':comparison.comparison.percentChange<0?'↓':'='} {Math.abs(comparison.comparison.percentChange).toFixed(1)}% vs prior period
                </div>
              )}
            </div>
          </div>

          {bill.extractionWarnings.length>0&&(
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <div className="mb-1 flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5"/>
                Extraction Review Notes
              </div>
              <ul className="list-disc space-y-0.5 pl-5">
                {bill.extractionWarnings.map((w,i)=><li key={i}>{w}</li>)}
              </ul>
            </div>
          )}
        </Card>
      </div>

      {error&&(
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {message&&(
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4"/>
          {message}
        </div>
      )}

      {/* Tabs */}
      <div className="statement-tabs">
        {tabs.map(t=>(
          <button
            key={t.id}
            aria-pressed={tab===t.id}
            type="button"
            onClick={()=>switchTab(t.id)}
            className={cn(
              'inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer',
              tab===t.id
                ?'border-indigo-600 text-indigo-600'
                :'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900',
            )}
          >
            {t.label}
            {t.count!==undefined&&(
              <span className={cn('rounded-full px-1.5 py-0.5 text-[11px]',tab===t.id?'bg-indigo-50 text-indigo-700':'bg-slate-100 text-slate-600')}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab: Breakdown */}
      {tab==='breakdown'&&(
        <div className="space-y-5">
          {/* Summary strip */}
          <div className="metrics">
            {[
              {label:'Core Charges',value:formatMoney(bill.analysis.summary.main,bill.currency)},
              {label:'Taxes & Duties',value:formatMoney(bill.analysis.summary.tax,bill.currency)},
              {label:'Fees & Surcharges',value:formatMoney(bill.analysis.summary.fees,bill.currency)},
              {label:'Computed Sum',value:formatMoney(bill.analysis.summary.computed,bill.currency)},
            ].map(stat=>(
              <Card key={stat.label}>
                <CardContent className="p-4">
                  <div className="text-xs font-medium text-slate-500">{stat.label}</div>
                  <div className="mt-1 tabular-nums text-xl font-bold text-slate-900">{stat.value}</div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Charges table */}
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>Itemized charges</CardTitle>
                <CardDescription>Compare each original line with its explanation.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-slate-100">
                  {bill.charges.map(c=>{
                    const flagged=bill.anomalies.some(a=>a.chargeId===c.id)
                    return (
                      <div key={c.id} className={cn('px-5 py-3.5',flagged&&'bg-rose-50/40')}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-slate-900">{c.description}</span>
                              <span
                                className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium"
                                style={{backgroundColor:'var(--wash)',color:'var(--color-slate-800)'}}
                              >
                                {CATEGORY_LABELS[c.category]}
                              </span>
                              {flagged&&<Badge variant="danger">Flagged</Badge>}
                            </div>
                            {c.originalDescription!==c.description&&<p className="mt-1 text-xs text-slate-500">Original line · {c.originalDescription}</p>}
                            <p className="mt-1 text-sm leading-relaxed text-slate-600">{c.explanation}</p>
                          </div>
                          <div className={cn('tabular-nums text-sm font-semibold',c.amount!==null&&c.amount<0?'text-emerald-600':'text-slate-900')}>
                            {formatMoney(c.amount,bill.currency)}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                  {bill.charges.length===0&&(
                    <div className="px-5 py-8 text-center text-sm text-slate-500">
                      No line items parsed. Open <button onClick={()=>switchTab('edit')} className="font-medium text-indigo-600 underline cursor-pointer">Review &amp; Edit</button> to add charges manually.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Charge categories and observations */}
            <div className="space-y-5 lg:col-span-4">
              {categoryBreakdown.length>0&&(
                <Card>
                  <CardHeader>
                    <CardTitle>Charges by category</CardTitle>
                    <CardDescription>Positive amounts before credits and discounts.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <SpendingBreakdown entries={categoryBreakdown} currency={bill.currency}/>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-indigo-600"/>
                    Key Observations
                  </CardTitle>
                  {bill.analysis.analysisStatus==='partial'&&<p role="status" className="text-xs text-amber-800">AI enrichment was unavailable. Local rules filled in the analysis.</p>}
                  <CardDescription>Engine · {bill.analysis.aiProvider==='local-rules'?'Local rules':bill.analysis.aiProvider}{bill.analysis.model?` (${bill.analysis.model})`:''}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-2 text-xs leading-relaxed text-slate-600">
                    {bill.analysis.summary.observations.map((o,i)=>(
                      <li key={i} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500"/><span>{o}</span></li>
                    ))}
                  </ul>
                  <div className="border-t border-slate-100 pt-3">
                    <div className="mb-2 text-xs font-semibold text-slate-900">Recommended Next Steps</div>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600">
                      {bill.analysis.summary.steps.map((s,i)=>(
                        <li key={i} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"/><span>{s}</span></li>
                      ))}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Anomalies */}
      {tab==='anomalies'&&(
        <div className="space-y-3">
          {bill.anomalies.length===0?(
            <Card className="py-12 text-center">
              <CardContent>
                <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-500"/>
                <h3 className="text-base font-semibold text-slate-900">No anomalies flagged</h3>
                <p className="mt-1 text-sm text-slate-500">Totals reconcile cleanly and no duplicate or penalty charges were detected.</p>
              </CardContent>
            </Card>
          ):(
            bill.anomalies.map(a=>(
              <Card key={a.id} className={cn('border',SEVERITY_STYLES[a.severity].border,SEVERITY_STYLES[a.severity].bg)}>
                <CardContent className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',SEVERITY_STYLES[a.severity].badge)}>
                        <span className={cn('h-1.5 w-1.5 rounded-full',SEVERITY_STYLES[a.severity].dot)}/>
                        {a.severity}
                      </span>
                      {a.status&&a.status!=='open'&&(
                        <Badge variant={a.status==='disputed'?'warning':'success'}>
                          {a.status==='disputed'?'Disputed':'Resolved'}
                        </Badge>
                      )}
                      <h3 className="text-base font-semibold text-slate-900">{a.title}</h3>
                    </div>
                    {a.amount!==null&&(
                      <span className="tabular-nums text-base font-bold text-slate-900">
                        {formatMoney(a.amount,bill.currency)}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-slate-700">{a.description}</p>
                  <div className="mt-3 rounded-lg bg-white/80 p-3 text-xs text-slate-600 ring-1 ring-slate-200/70">
                    <span className="font-semibold text-slate-900">Evidence:</span> {a.evidence}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                    <div><span className="font-semibold text-slate-900">Recommendation:</span> {a.recommendation}</div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={()=>{
                        setDisputeAnomalyId(a.id)
                        switchTab('dispute')
                        if(bill.demo||!config?.ai)void generateDispute(a.id)
                      }}
                    >
                      <Mail className="h-3.5 w-3.5"/>
                      {config?.ai&&!bill.demo?'Review draft options':'Draft Dispute'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Tab: Compare */}
      {tab==='compare'&&(
        <div className="space-y-5">
          {comparison&&comparison.candidates.length>0&&(!bill.customer.accountNumber||comparison.candidates.length>1)&&(
            <div className="space-y-2 text-sm text-slate-700">
              {!bill.customer.accountNumber&&(
                <p id="account-warning">Both statements lack account numbers. Select an earlier bill only if you can confirm it belongs to the same account.</p>
              )}
              <label className="block font-medium">Earlier statement
                <Select
                  className="mt-1 max-w-md"
                  disabled={comparing}
                  aria-describedby={bill.customer.accountNumber?undefined:'account-warning'}
                  value={comparison.previous?.id??''}
                  onChange={e=>void handleCompareChange(e.target.value)}
                >
                  <option value="" disabled>Choose a matching bill</option>
                  {comparison.candidates.map(c=>(
                    <option key={c.id} value={c.id}>
                      {c.provider??'Bill'} — {formatDate(c.billingPeriodEnd)} ({formatMoney(c.totalAmount,c.currency)})
                    </option>
                  ))}
                </Select>
              </label>
              {comparing&&<p role="status">Comparing statements…</p>}
            </div>
          )}
          {!comparison?.comparison&&!comparison?.candidates.length&&(
            <Card className="py-12 text-center">
              <CardContent className="mx-auto max-w-md space-y-2">
                <GitCompare className="mx-auto h-8 w-8 text-slate-300"/>
                <h2 className="text-base font-semibold text-slate-900">No comparable prior bill yet</h2>
                <p className="text-sm text-slate-500">
                  Check this bill’s start and end dates in Review &amp; Edit. Choose a later bill in History or upload an earlier {BILL_TYPE_LABELS[bill.billType].toLowerCase()} statement with matching provider, account and currency. Demo and personal bills are compared separately.
                </p>
              </CardContent>
            </Card>
          )}
          {comparison?.comparison&&(
            <>
              <div className="text-sm text-slate-600">
                  Current period <strong className="text-slate-900">{formatDate(bill.billingPeriodStart)} – {formatDate(bill.billingPeriodEnd)}</strong>
                  <br/>Previous period <strong className="text-slate-900">{formatDate(comparison.previous?.billingPeriodStart)} – {formatDate(comparison.previous?.billingPeriodEnd)}</strong>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs text-slate-500">Previous Total</div>
                    <div className="mt-1 tabular-nums text-xl font-bold text-slate-900">
                      {formatMoney(comparison.comparison.previousTotal,bill.currency)}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs text-slate-500">Current Total</div>
                    <div className="mt-1 tabular-nums text-xl font-bold text-slate-900">
                      {formatMoney(comparison.comparison.currentTotal,bill.currency)}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs text-slate-500">Change</div>
                    <div className={cn('mt-1 tabular-nums text-xl font-bold',(comparison.comparison.absoluteChange??0)>0?'text-rose-600':(comparison.comparison.absoluteChange??0)<0?'text-emerald-600':'text-slate-900')}>
                      {(comparison.comparison.absoluteChange??0)>0?'+':''}{formatMoney(comparison.comparison.absoluteChange,bill.currency)}
                      {comparison.comparison.percentChange!==null&&(
                        <span className="ml-1.5 text-sm font-medium">({comparison.comparison.percentChange>0?'+':''}{comparison.comparison.percentChange.toFixed(1)}%)</span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Side-by-Side Line Item Comparison</CardTitle>
                  {comparison.comparison.lineChanges.some(l=>l.status==='unknown')&&(
                    <CardDescription>Some amounts are missing. Review the original statements before comparing those lines.</CardDescription>
                  )}
                </CardHeader>
                <CardContent>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparison.comparison.lineChanges.map(l=>({name:l.description,Previous:l.previousAmount,Current:l.currentAmount}))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false}/>
                        <XAxis dataKey="name" tick={{fontSize:11,fill:'var(--chart-axis)'}} axisLine={false} tickLine={false}/>
                        <YAxis tick={{fontSize:11,fill:'var(--chart-axis)'}} axisLine={false} tickLine={false}/>
                        <Tooltip formatter={v=>formatMoney(Number(v),bill.currency)} contentStyle={{borderRadius:'10px',border:'1px solid var(--line)',fontSize:'12px'}}/>
                        <Legend wrapperStyle={{fontSize:'12px'}}/>
                        <Bar isAnimationActive={false} dataKey="Previous" fill="var(--rule)" radius={[4,4,0,0]}/>
                        <Bar isAnimationActive={false} dataKey="Current" fill="var(--ink)" radius={[4,4,0,0]}/>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card className="overflow-hidden">
                <div className="overflow-x-auto" role="region" aria-label="Line item comparison" tabIndex={0}>
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Line Item</th>
                        <th className="px-3 py-3 text-right">Previous</th>
                        <th className="px-3 py-3 text-right">Current</th>
                        <th className="px-3 py-3 text-right">Change</th>
                        <th className="px-5 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {comparison.comparison.lineChanges.map((l,i)=>(
                        <tr key={i}>
                          <td className="px-5 py-3 font-medium text-slate-900">{l.description}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{formatMoney(l.previousAmount,bill.currency)}</td>
                          <td className="px-3 py-3 text-right tabular-nums font-medium text-slate-900">{formatMoney(l.currentAmount,bill.currency)}</td>
                          <td className={cn('px-3 py-3 text-right tabular-nums font-semibold',(l.delta??0)>0?'text-rose-600':(l.delta??0)<0?'text-emerald-600':'text-slate-500')}>
                            {(l.delta??0)>0?'+':''}{formatMoney(l.delta,bill.currency)}
                            {l.percentChange!==null&&<div className="text-xs">{l.percentChange>0?'+':''}{l.percentChange.toFixed(1)}%</div>}
                          </td>
                          <td className="px-5 py-3">
                            <Badge variant={l.status==='increased'||l.status==='added'?'danger':l.status==='decreased'||l.status==='removed'?'success':'neutral'}>
                              {l.status==='unknown'?'Needs review':l.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* Tab: Ask AI */}
      {tab==='assistant'&&(
        <Card className="flex min-h-[420px] flex-col overflow-hidden">
          <CardHeader className="border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600"/>
                  Ask AI About This Bill
                </CardTitle>
                <CardDescription>{config?.ai?'Ask about charges, findings or changes from the previous bill.':'Local analysis is available for charges, findings and comparisons.'}</CardDescription>
              </div>
              {!config?.ai&&(
                <Button asChild variant="outline" size="sm">
                  <Link to="/settings">View AI status</Link>
                </Button>
              )}
            </div>
          </CardHeader>
          <div role="log" aria-label="Bill conversation" className="flex-1 space-y-3 overflow-y-auto p-5">
            {config?.ai&&<p className="text-xs text-slate-600">Sending a question shares your chat, bill details and comparison with {config.host}.</p>}
            {chatMsgs.length===0?(
              <div className="space-y-4 py-6 text-center">
                <Bot className="mx-auto h-8 w-8 text-indigo-500"/>
                <p className="text-xs text-slate-500">Pick a quick question or ask anything about this statement.</p>
                <div className="mx-auto flex max-w-xl flex-wrap justify-center gap-2">
                  {[
                    'Why is this bill higher or lower than last cycle?',
                    'Which charges look suspicious or disputable?',
                    'Break down all taxes and fees simply',
                  ].map(prompt=>(
                    <button
                      key={prompt}
                      type="button"
                      disabled={chatBusy}
                      onClick={()=>void sendBillChat(prompt)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ):(
              chatMsgs.map((m,i)=>(
                <div key={i} className={`flex gap-2.5 ${m.role==='user'?'justify-end':''}`}>
                  {m.role==='assistant'&&(
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                      <Bot className="h-3.5 w-3.5"/>
                    </div>
                  )}
                  <div className={`min-w-0 max-w-[82%] [overflow-wrap:anywhere] rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap ${m.role==='user'?'bg-indigo-600 text-white':'bg-slate-100 text-slate-900'}`}>
                    {m.content}
                    {m.response&&<AnswerSources response={m.response} onBillUpdated={handleBillUpdated}/>}
                  </div>
                  {m.role==='user'&&(
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                      <User className="h-3.5 w-3.5"/>
                    </div>
                  )}
                </div>
              ))
            )}
            {chatBusy&&(
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin"/>Thinking…
              </div>
            )}
          </div>
          <form onSubmit={e=>{e.preventDefault();void sendBillChat(chatInput)}} className="flex gap-2 border-t border-slate-200 bg-white p-3">
            <Input
              aria-label="Question about this bill"
              value={chatInput}
              onChange={e=>setChatInput(e.target.value)}
              placeholder="Ask a question about this bill…"
              disabled={chatBusy}
            />
            <Button aria-label="Send question" type="submit" variant="primary" disabled={chatBusy||!chatInput.trim()}>
              <Send className="h-4 w-4"/>Send
            </Button>
          </form>
        </Card>
      )}

      {/* Tab: Dispute Email */}
      {tab==='dispute'&&(
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-indigo-600"/>
                Dispute Email Generator
              </CardTitle>
              <CardDescription>
                Draft a ready-to-send message to {bill.provider??'your provider'} citing exact figures and evidence.
                {config?.ai&&!bill.demo?` Generating a draft shares your name, statement details and selected finding with ${config.host}.`:' Uses a local template.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-12">
                <div className="md:col-span-6">
                  <label htmlFor="edit-finding-to-dispute" className="mb-1 block text-xs font-medium text-slate-700">Finding to dispute</label>
                  <Select id="edit-finding-to-dispute" value={disputeAnomalyId} onChange={e=>setDisputeAnomalyId(e.target.value)}>
                    <option value="">{bill.anomalies.length?'First finding on the bill':'General statement review'}</option>
                    {bill.anomalies.map(a=>(
                      <option key={a.id} value={a.id}>
                        [{a.severity}] {a.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="md:col-span-3">
                  <label htmlFor="edit-tone" className="mb-1 block text-xs font-medium text-slate-700">Tone</label>
                  <Select id="edit-tone" value={disputeTone} onChange={e=>setDisputeTone(e.target.value as 'polite'|'firm'|'formal')}>
                    <option value="polite">Polite</option>
                    <option value="firm">Firm</option>
                    <option value="formal">Formal</option>
                  </Select>
                </div>
                <div className="flex items-end md:col-span-3">
                  <Button variant="primary" className="w-full" onClick={()=>void generateDispute()} disabled={disputeBusy}>
                    {disputeBusy?<Loader2 className="h-4 w-4 animate-spin"/>:<Sparkles className="h-4 w-4"/>}
                    {disputeDraft?'Regenerate':'Generate Draft'}
                  </Button>
                </div>
              </div>

              {disputeDraft&&(
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={disputeDraft.engine==='local-template'?'neutral':'indigo'}>
                      Engine: {disputeDraft.engine}{disputeDraft.model?` · ${disputeDraft.model}`:''}
                    </Badge>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={()=>void copyDispute()}>
                        {copied?<Check className="h-3.5 w-3.5 text-emerald-600"/>:<Copy className="h-3.5 w-3.5"/>}
                        {copied?'Copied':'Copy Email'}
                      </Button>
                      <Button asChild variant="outline" size="sm">
                        <a href={`mailto:?subject=${encodeURIComponent(disputeDraft.subject)}&body=${encodeURIComponent(disputeDraft.body)}`}>
                          <Mail className="h-3.5 w-3.5"/>Open in Mail
                        </a>
                      </Button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="draft-subject" className="mb-1 block text-xs font-medium text-slate-600">Subject</label>
                    <Input id="draft-subject"
                      value={disputeDraft.subject}
                      onChange={e=>setDisputeDraft({...disputeDraft,subject:e.target.value})}
                    />
                  </div>
                  <div>
                    <label htmlFor="draft-body" className="mb-1 block text-xs font-medium text-slate-600">Email Body</label>
                    <Textarea id="draft-body"
                      rows={11}
                      value={disputeDraft.body}
                      onChange={e=>setDisputeDraft({...disputeDraft,body:e.target.value})}
                      className="text-xs leading-relaxed"
                    />
                  </div>
                  {disputeDraft.keyPoints.length>0&&(
                    <div className="text-xs text-slate-600">
                      <div className="mb-1 font-semibold text-slate-800">Key Points Covered:</div>
                      <ul className="list-disc space-y-0.5 pl-5">
                        {disputeDraft.keyPoints.map((kp,i)=><li key={i}>{kp}</li>)}
                      </ul>
                    </div>
                  )}
                  <GroundingMeta
                    engine={disputeDraft.engine}
                    model={disputeDraft.model}
                    citations={disputeDraft.citations}
                    policyCitations={disputeDraft.policyCitations}
                    verification={disputeDraft.verification}
                    trace={disputeDraft.trace}
                    proposedActions={disputeDraft.proposedActions}
                    onBillUpdated={handleBillUpdated}
                  />
                </div>
              )}

              {bill.disputes&&bill.disputes.length>0&&(
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <div className="text-xs font-semibold text-emerald-900">Saved Dispute Drafts ({bill.disputes.length})</div>
                  <div className="space-y-2">
                    {bill.disputes.map(saved=>(
                      <details key={saved.id} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs">
                        <summary className="cursor-pointer font-medium text-slate-800">
                          {saved.subject} · <span className="text-slate-500">{saved.tone} · {formatDate(saved.savedAt)}</span>
                        </summary>
                        <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-slate-700">{saved.body}</pre>
                      </details>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab: Review & Edit */}
      {tab==='edit'&&edit&&(
        <form onSubmit={handleSave} className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Statement Details</CardTitle>
              <CardDescription>Correct any OCR or parser fields, then save to re-run anomaly detection.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="edit-provider" className="mb-1 block text-xs font-medium text-slate-700">Provider</label>
                <Input id="edit-provider" value={edit.provider??''} onChange={e=>setEdit({...edit,provider:e.target.value})}/>
              </div>
              <div>
                <label htmlFor="edit-bill-type" className="mb-1 block text-xs font-medium text-slate-700">Bill Type</label>
                <Select id="edit-bill-type" value={edit.billType} onChange={e=>setEdit({...edit,billType:e.target.value as BillType})}>
                  {(Object.keys(BILL_TYPE_LABELS) as BillType[]).map(k=>(
                    <option key={k} value={k}>{BILL_TYPE_LABELS[k]}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label htmlFor="edit-currency-iso" className="mb-1 block text-xs font-medium text-slate-700">Currency (ISO)</label>
                <Input id="edit-currency-iso" maxLength={3} value={edit.currency??''} onChange={e=>setEdit({...edit,currency:e.target.value.toUpperCase()})} placeholder="INR"/>
              </div>
              <div>
                <label htmlFor="edit-period-start" className="mb-1 block text-xs font-medium text-slate-700">Period Start</label>
                <Input id="edit-period-start" type="date" value={edit.billingPeriodStart??''} onChange={e=>setEdit({...edit,billingPeriodStart:e.target.value})}/>
              </div>
              <div>
                <label htmlFor="edit-period-end" className="mb-1 block text-xs font-medium text-slate-700">Period End</label>
                <Input id="edit-period-end" type="date" value={edit.billingPeriodEnd??''} onChange={e=>setEdit({...edit,billingPeriodEnd:e.target.value})}/>
              </div>
              <div>
                <label htmlFor="edit-due-date" className="mb-1 block text-xs font-medium text-slate-700">Due Date</label>
                <Input id="edit-due-date" type="date" value={edit.dueDate??''} onChange={e=>setEdit({...edit,dueDate:e.target.value})}/>
              </div>
              <div>
                <label htmlFor="edit-total-amount" className="mb-1 block text-xs font-medium text-slate-700">Total Amount</label>
                <Input id="edit-total-amount" type="number" step="0.01" value={edit.totalAmount??''} onChange={e=>setEdit({...edit,totalAmount:e.target.value===''?null:Number(e.target.value)})}/>
              </div>
              <div>
                <label htmlFor="edit-customer-name" className="mb-1 block text-xs font-medium text-slate-700">Customer Name</label>
                <Input id="edit-customer-name" value={edit.customer.name??''} onChange={e=>setEdit({...edit,customer:{...edit.customer,name:e.target.value}})}/>
              </div>
              <div>
                <label htmlFor="edit-account-number" className="mb-1 block text-xs font-medium text-slate-700">Account Number</label>
                <Input id="edit-account-number" value={edit.customer.accountNumber??''} onChange={e=>setEdit({...edit,customer:{...edit.customer,accountNumber:e.target.value}})}/>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Line Items</CardTitle>
                <CardDescription>Add, remove, or update extracted charges.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={()=>setEdit({...edit,charges:[...edit.charges,{description:'',originalDescription:'',amount:null,category:'other',explanation:null,confidence:1}]})}
              >
                <Plus className="h-3.5 w-3.5"/>Add Line
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {edit.charges.map((c,idx)=>(
                <div key={idx} className="grid items-center gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <Input
                      aria-label={`Description for line ${idx+1}`}
                      value={c.description}
                      placeholder="Description"
                      onChange={e=>{
                        const next=[...edit.charges]
                        next[idx]={...next[idx],description:e.target.value}
                        setEdit({...edit,charges:next})
                      }}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Select
                      aria-label={`Category for line ${idx+1}`}
                      value={c.category}
                      onChange={e=>{
                        const next=[...edit.charges]
                        next[idx]={...next[idx],category:e.target.value as ChargeCategory}
                        setEdit({...edit,charges:next})
                      }}
                    >
                      {(Object.keys(CATEGORY_LABELS) as ChargeCategory[]).map(k=>(
                        <option key={k} value={k}>{CATEGORY_LABELS[k]}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      type="number"
                      step="0.01"
                      aria-label={`Amount for line ${idx+1}`}
                      value={c.amount??''}
                      placeholder="Amount"
                      onChange={e=>{
                        const next=[...edit.charges]
                        next[idx]={...next[idx],amount:e.target.value===''?null:Number(e.target.value)}
                        setEdit({...edit,charges:next})
                      }}
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove for line ${idx+1}`}
                      onClick={()=>setEdit({...edit,charges:edit.charges.filter((_,i)=>i!==idx)})}
                    >
                      <Trash2 className="h-4 w-4 text-slate-400 hover:text-rose-600"/>
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={()=>{setEdit(billToEditable(bill));switchTab('breakdown')}}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving?<Loader2 className="h-4 w-4 animate-spin"/>:<Save className="h-4 w-4"/>}
              Save &amp; Re-analyze
            </Button>
          </div>
        </form>
      )}

      {/* Tab: Raw Text */}
      {tab==='raw'&&(
        <Card>
          <CardHeader>
            <CardTitle>Raw Extracted Text</CardTitle>
            <CardDescription>
              Source text extracted from the uploaded file or pasted directly.
              {Number.isFinite(highlightStart)&&highlightStart>0&&` Highlighting cited lines ${highlightStart}${highlightEnd>highlightStart?`–${highlightEnd}`:''}.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-[520px] overflow-auto rounded-lg bg-slate-900 py-3 font-mono text-xs leading-relaxed text-white">
              {bill.extractedText.split('\n').map((line,idx)=>{
                const lineNum=idx+1
                const highlighted=Number.isFinite(highlightStart)&&highlightStart>0&&lineNum>=highlightStart&&lineNum<=highlightEnd
                return (
                  <div
                    key={lineNum}
                    ref={highlighted&&lineNum===highlightStart?el=>{el?.scrollIntoView({block:'center'})}:undefined}
                    className={cn(
                      'flex gap-3 px-4 py-0.5 whitespace-pre-wrap',
                      highlighted&&'bg-amber-400/25 border-l-2 border-amber-300',
                    )}
                  >
                    <span className="w-8 shrink-0 select-none text-right text-slate-400 tabular-nums">{lineNum}</span>
                    <span className="min-w-0 flex-1">{line||' '}</span>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
