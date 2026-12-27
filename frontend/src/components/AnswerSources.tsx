import {useState} from 'react'
import {Link} from 'react-router'
import {AlertTriangle,BookOpen,Check,CheckCircle2,Loader2,ShieldCheck,X} from 'lucide-react'
import {api,apiError} from '../lib/api'
import type {AgentAction,AgentCitation,AgentResponse,AgentTraceStep,Bill,ChatTurn,PolicyCitation,VerificationReport} from '../lib/types'

export type ChatMessage=ChatTurn & {response?:AgentResponse}

function citationLink(source:AgentCitation):string{
  if(source.kind==='statement'&&source.lineStart){
    const params=new URLSearchParams({tab:'raw',lineStart:String(source.lineStart)})
    if(source.lineEnd)params.set('lineEnd',String(source.lineEnd))
    return `/bills/${source.billId}?${params.toString()}`
  }
  if(source.kind==='findings')return `/bills/${source.billId}?tab=anomalies`
  return `/bills/${source.billId}`
}

export function ActionProposals({
  actions,
  onBillUpdated,
}:{
  actions:AgentAction[]
  onBillUpdated?:(bill:Bill)=>void
}){
  const [statuses,setStatuses]=useState<Record<string,AgentAction['status']>>({})
  const [busyId,setBusyId]=useState<string|null>(null)
  const [error,setError]=useState<string|null>(null)

  const decide=async(action:AgentAction,decision:'approve'|'dismiss')=>{
    setBusyId(action.id)
    setError(null)
    try{
      const result=decision==='approve'
        ?await api.approveAction(action.id)
        :await api.dismissAction(action.id)
      setStatuses(prev=>({...prev,[action.id]:result.action.status}))
      if(result.bill&&onBillUpdated)onBillUpdated(result.bill)
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusyId(null)
    }
  }

  if(!actions.length)return null
  return (
    <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="font-semibold text-slate-700">Proposed Actions (review before applying)</p>
      {error&&<p role="alert" className="text-rose-700">{error}</p>}
      <div className="space-y-1.5">
        {actions.map(action=>{
          const status=statuses[action.id]??action.status
          const busy=busyId===action.id
          return (
            <div key={action.id} className="rounded-lg border border-slate-200 bg-white p-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-800">{action.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{action.reason}</p>
                </div>
                {status==='pending'?(
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={()=>void decide(action,'approve')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      {busy?<Loader2 className="h-3 w-3 animate-spin"/>:<Check className="h-3 w-3"/>}
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={()=>void decide(action,'dismiss')}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      <X className="h-3 w-3"/>
                      Dismiss
                    </button>
                  </div>
                ):(
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${status==='approved'?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-600'}`}>
                    {status==='approved'&&<CheckCircle2 className="h-3 w-3"/>}
                    {status==='approved'?'Approved':'Dismissed'}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function GroundingMeta({
  engine,
  model,
  rewrittenQuery,
  citations=[],
  policyCitations=[],
  verification,
  trace=[],
  proposedActions=[],
  onBillUpdated,
}:{
  engine:string
  model:string|null
  rewrittenQuery?:string|null
  citations?:AgentCitation[]
  policyCitations?:PolicyCitation[]
  verification?:VerificationReport
  trace?:AgentTraceStep[]
  proposedActions?:AgentAction[]
  onBillUpdated?:(bill:Bill)=>void
}){
  return (
    <div className="mt-2 space-y-2 whitespace-normal text-xs text-slate-600">
      <div className="flex flex-wrap items-center gap-2">
        <span>{engine==='local-rag'?'Local hybrid RAG':engine==='grounded-agent-local'?'Grounded local agent':model||'AI provider'}</span>
        {verification&&(
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${verification.verified?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-800'}`}
            title={`Numeric faithfulness: ${Math.round(verification.numericFaithfulness*100)}%`}
          >
            {verification.verified?<ShieldCheck className="h-3 w-3"/>:<AlertTriangle className="h-3 w-3"/>}
            {verification.verified
              ?`Verified${verification.numericClaimsChecked?` · ${verification.numericClaimsChecked} number${verification.numericClaimsChecked===1?'':'s'} checked`:''}`
              :'Needs source review'}
          </span>
        )}
      </div>

      {rewrittenQuery&&(
        <p className="text-[11px] text-slate-500">
          Follow-up expanded: <span className="italic text-slate-700">{rewrittenQuery}</span>
        </p>
      )}

      {citations.length>0&&(
        <div className="border-t border-slate-200 pt-2">
          <p className="mb-1 font-semibold text-slate-700">Bill Sources</p>
          <div className="flex flex-wrap gap-1.5">
            {citations.map((source,idx)=>(
              <Link
                key={`${source.billId}-${source.chunkId??idx}`}
                to={citationLink(source)}
                title={source.snippet||source.title}
                className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 hover:border-slate-400 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <span className="font-medium">{source.title}</span>
                {source.periodEnd&&` · ${source.periodEnd}`}
                {source.lineStart&&source.kind==='statement'&&` · p.${source.page??1} L${source.lineStart}${source.lineEnd&&source.lineEnd!==source.lineStart?`-${source.lineEnd}`:''}`}
                {` [${source.id}]`}
              </Link>
            ))}
          </div>
          {citations.some(c=>c.snippet)&&(
            <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-500">
              {citations.filter(c=>c.snippet).slice(0,2).map((c,idx)=>(
                <li key={`snip-${c.billId}-${idx}`} className="truncate">
                  <span className="font-medium text-slate-700">[{c.id}]</span> {c.snippet}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {policyCitations.length>0&&(
        <div className="border-t border-slate-200 pt-2">
          <p className="mb-1 flex items-center gap-1 font-semibold text-slate-700">
            <BookOpen className="h-3 w-3 text-indigo-600"/>
            Reference Policy Notes
          </p>
          <div className="space-y-1">
            {policyCitations.map(policy=>(
              <div key={policy.id} className="rounded-lg border border-indigo-100 bg-indigo-50/40 px-2.5 py-1.5">
                <p className="font-medium text-slate-800">{policy.topic} <span className="text-[11px] text-indigo-700">[{policy.id}]</span></p>
                <p className="mt-0.5 text-[11px] text-slate-600">{policy.snippet}</p>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[10px] text-slate-500">{policyCitations[0].disclaimer}</p>
        </div>
      )}

      <ActionProposals actions={proposedActions} onBillUpdated={onBillUpdated}/>

      {trace.length>0&&(
        <details>
          <summary className="cursor-pointer py-1 font-semibold text-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-600">
            {engine==='local-rag'?'Analysis steps':'Agent trace'} ({trace.length})
          </summary>
          <ol className="mt-1 list-decimal space-y-1 pl-4">
            {trace.map((step,index)=><li key={index}>{step.tool.replaceAll('_',' ')} — {step.summary}</li>)}
          </ol>
        </details>
      )}
    </div>
  )
}

export function AnswerSources({
  response,
  onBillUpdated,
}:{
  response:AgentResponse
  onBillUpdated?:(bill:Bill)=>void
}){
  return (
    <GroundingMeta
      engine={response.engine}
      model={response.model}
      rewrittenQuery={response.rewrittenQuery}
      citations={response.citations}
      policyCitations={response.policyCitations}
      verification={response.verification}
      trace={response.trace}
      proposedActions={response.proposedActions}
      onBillUpdated={onBillUpdated}
    />
  )
}
