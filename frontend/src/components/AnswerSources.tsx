import {Link} from 'react-router'
import type {AgentResponse,ChatTurn} from '../lib/types'

export type ChatMessage=ChatTurn & {response?:AgentResponse}

export function AnswerSources({response}:{response:AgentResponse}){
  const {engine,model,citations,trace}=response
  return (
    <div className="mt-2 space-y-2 whitespace-normal text-xs text-slate-600">
      <p>{engine==='local-rag'?'Local bill analysis':model||'AI provider'}</p>
      {citations.length>0&&(
        <div className="border-t border-slate-200 pt-2">
          <p className="mb-1 font-semibold text-slate-700">Sources</p>
          <div className="flex flex-wrap gap-1.5">
            {citations.map(source=>(
              <Link key={source.billId} to={`/bills/${source.billId}`}
                className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 hover:border-slate-400 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600">
                {source.title}{source.periodEnd&&` · ${source.periodEnd}`}
                {engine==='provider-agent'&&` [${source.id}]`}
              </Link>
            ))}
          </div>
        </div>
      )}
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
