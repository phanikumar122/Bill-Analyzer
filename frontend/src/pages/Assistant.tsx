import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router'
import {Bot,Download,Loader2,Send,Settings,Sparkles,Trash2,User} from 'lucide-react'
import {AnswerSources,type ChatMessage} from '../components/AnswerSources'
import {useAuth} from '../context/AuthContext'
import {api,apiError} from '../lib/api'
import type {ChatTurn} from '../lib/types'
import {Badge} from '../components/ui/badge'
import {Button} from '../components/ui/button'
import {Card,CardContent} from '../components/ui/card'
import {Input} from '../components/ui/input'

const STARTERS=[
  'Summarize my total spending and highest bills',
  'Which duplicate or unusual charges should I dispute?',
  'How much did I spend on fees and taxes across all bills?',
  'Compare my electricity bills and explain what changed',
]

export function Assistant(){
  const {config}=useAuth()
  const [messages,setMessages]=useState<ChatMessage[]>([])
  const [input,setInput]=useState('')
  const [busy,setBusy]=useState(false)
  const [exportBusy,setExportBusy]=useState(false)
  const [error,setError]=useState<string|null>(null)
  const endRef=useRef<HTMLDivElement>(null)

  useEffect(()=>{
    if(messages.length)endRef.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  },[messages,busy])

  const send=async(text:string)=>{
    const q=text.trim()
    if(!q||busy)return
    setError(null)
    const history:ChatTurn[]=messages.map(m=>({role:m.role,content:m.content}))
    setMessages(prev=>[...prev,{role:'user',content:q}])
    setInput('')
    setBusy(true)
    try{
      const res=await api.chatGlobal(q,history)
      setMessages(prev=>[...prev,{role:'assistant',content:res.answer,response:res}])
    }catch(err){
      setMessages(previous=>previous.slice(0,-1))
      setInput(q)
      setError(apiError(err))
    }finally{
      setBusy(false)
    }
  }

  const exportDataset=async()=>{
    setExportBusy(true)
    setError(null)
    try{await api.downloadFineTuneDataset()}
    catch(err){setError(apiError(err))}
    finally{setExportBusy(false)}
  }

  return (
    <div className="workspace-page mx-auto flex max-w-4xl flex-col gap-5">
      <div className="page-intro flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="page-kicker">Your bill copilot</p>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Ask AI Assistant</h1>
            {config?.ai
              ?<Badge variant="success">Provider configured · {config.host}{config.fallbackHost?` → ${config.fallbackHost}`:''}</Badge>
              :<Badge variant="neutral">Local RAG mode</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {config?.ai?`Your question, chat history and relevant bill details are shared with ${config.host}${config.fallbackHost?` (fallback: ${config.fallbackHost})`:''}.`:'Search bills, check totals and compare statements locally. Ask about demo bills to see sample results separately.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={exportBusy} onClick={()=>void exportDataset()}>
            {exportBusy?<Loader2 className="h-3.5 w-3.5 animate-spin"/>:<Download className="h-3.5 w-3.5"/>}
            Export training set
          </Button>
          {messages.length>0&&(
            <Button variant="outline" size="sm" disabled={busy} onClick={()=>{setMessages([]);setError(null)}}>
              <Trash2 className="h-3.5 w-3.5"/>Clear Chat
            </Button>
          )}
        </div>
      </div>

      {!config?.ai&&(
        <Card className="border-indigo-200 bg-indigo-50/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Sparkles className="h-5 w-5"/>
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">Local hybrid RAG + policy grounding is active</div>
                <p className="mt-0.5 text-xs text-slate-600">
                  Persistent SQLite RRF retrieval, reference policy notes, numeric verification, and reviewable action proposals work offline. Connect a provider for model-led tool selection.
                </p>
              </div>
            </div>
            <Button asChild variant="primary" size="sm">
              <Link to="/settings"><Settings className="h-3.5 w-3.5"/>View AI status</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {error&&(
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <Card className="flex min-h-[480px] flex-col overflow-hidden">
        <div role="log" aria-label="Bill conversation" className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length===0?(
            <div className="flex h-full flex-col items-center justify-center py-10 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                <Bot className="h-6 w-6"/>
              </div>
              <h2 className="text-base font-semibold text-slate-900">What would you like to know about your bills?</h2>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Ask about a charge or compare statements. Check the answer against your original bills.
              </p>
              <div className="mt-6 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                {STARTERS.map(prompt=>(
                  <button
                    key={prompt}
                    type="button"
                    disabled={busy}
                    onClick={()=>void send(prompt)}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ):(
            messages.map((m,i)=>(
              <div key={i} className={`flex gap-3 ${m.role==='user'?'justify-end':''}`}>
                {m.role==='assistant'&&(
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                    <Bot className="h-4 w-4"/>
                  </div>
                )}
                <div className={`min-w-0 max-w-[82%] [overflow-wrap:anywhere] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${m.role==='user'?'bg-indigo-600 text-white':'bg-slate-100 text-slate-900'}`}>
                  {m.content}
                  {m.response&&<AnswerSources response={m.response}/>}
                </div>
                {m.role==='user'&&(
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                    <User className="h-4 w-4"/>
                  </div>
                )}
              </div>
            ))
          )}
          {busy&&(
            <div className="flex items-center gap-3 text-sm text-slate-500">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
                <Loader2 className="h-4 w-4 animate-spin"/>
              </div>
              Thinking…
            </div>
          )}
          <div ref={endRef}/>
        </div>

        <form
          onSubmit={e=>{e.preventDefault();void send(input)}}
          className="flex gap-2 border-t border-slate-200 bg-white p-3"
        >
          <Input
            aria-label="Question about your bills"
            value={input}
            onChange={e=>setInput(e.target.value)}
            placeholder="Ask about your bills, charges, anomalies, or spending…"
            disabled={busy}
          />
          <Button type="submit" variant="primary" disabled={busy||!input.trim()}>
            <Send className="h-4 w-4"/>
            Send
          </Button>
        </form>
      </Card>
    </div>
  )
}
