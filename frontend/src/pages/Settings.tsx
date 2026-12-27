import {useEffect,useState} from 'react'
import {useNavigate} from 'react-router'
import {CheckCircle2,ChevronDown,ChevronUp,Cpu,Eye,EyeOff,Loader2,LogOut,Plus,RefreshCw,RotateCcw,Save,ShieldCheck,Sparkles,Trash2,Zap} from 'lucide-react'
import {useAuth} from '../context/AuthContext'
import {api,apiError} from '../lib/api'
import type {AiSettings} from '../lib/types'
import {Badge} from '../components/ui/badge'
import {Button} from '../components/ui/button'
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from '../components/ui/card'
import {Input,Select} from '../components/ui/input'

const PRESETS=[
  {label:'NousAI',baseUrl:'https://nousai.site/api/v1',model:'openai/gpt-oss-120b'},
  {label:'OpenAI',baseUrl:'https://api.openai.com/v1',model:'gpt-4o-mini'},
  {label:'OpenRouter',baseUrl:'https://openrouter.ai/api/v1',model:'openai/gpt-4o-mini'},
  {label:'Groq',baseUrl:'https://api.groq.com/openai/v1',model:'llama-3.3-70b-versatile'},
  {label:'Gemini (Compat)',baseUrl:'https://generativelanguage.googleapis.com/v1beta/openai',model:'gemini-2.5-flash'},
  {label:'Local Ollama',baseUrl:'http://localhost:11434/v1',model:'llama3.2'},
]

type HeaderRow={key:string,value:string}

export function Settings(){
  const {user,config,logout,deleteAccount,refresh}=useAuth()
  const navigate=useNavigate()
  const [theme,setTheme]=useState(document.documentElement.dataset.preference??'system')
  const changeTheme=(choice:string)=>{
    setTheme(choice)
    document.documentElement.dataset.preference=choice
    window.dispatchEvent(new Event('themechange'))
    try{localStorage.setItem('bill-theme',choice)}catch{setError('Theme applied for this tab only. Browser storage is unavailable.')}
  }
  const [busy,setBusy]=useState<'demo'|'logout'|'delete'|'save'|'test'|'models'|'reset'|null>(null)
  const [message,setMessage]=useState<string|null>(null)
  const [error,setError]=useState<string|null>(null)

  // AI settings state
  const [ai,setAi]=useState<AiSettings|null>(null)
  const [enabled,setEnabled]=useState(true)
  const [baseUrl,setBaseUrl]=useState('https://nousai.site/api/v1')
  const [apiKey,setApiKey]=useState('')
  const [showKey,setShowKey]=useState(false)
  const [model,setModel]=useState('openai/gpt-oss-120b')
  const [chatPath,setChatPath]=useState('/chat/completions')
  const [useAiParsing,setUseAiParsing]=useState(true)
  const [visionEnabled,setVisionEnabled]=useState(false)
  const [temperature,setTemperature]=useState(0.2)
  const [maxTokens,setMaxTokens]=useState(2000)
  const [timeoutSec,setTimeoutSec]=useState(30)
  const [headers,setHeaders]=useState<HeaderRow[]>([])
  const [showAdvanced,setShowAdvanced]=useState(false)
  const [models,setModels]=useState<string[]>([])
  const [testResult,setTestResult]=useState<{ok:boolean,text:string}|null>(null)

  const applyAi=(s:AiSettings)=>{
    setAi(s)
    setEnabled(s.enabled)
    setBaseUrl(s.baseUrl)
    setApiKey('')
    setModel(s.model)
    setChatPath(s.chatPath)
    setUseAiParsing(s.useAiParsing)
    setVisionEnabled(s.visionEnabled)
    setTemperature(s.temperature)
    setMaxTokens(s.maxTokens)
    setTimeoutSec(Math.round(s.timeoutMs/1000))
    setHeaders(Object.entries(s.extraHeaders).map(([key,value])=>({key,value})))
  }

  useEffect(()=>{
    if(user?.canManageAI)api.getAiSettings().then(applyAi).catch(err=>setError(apiError(err)))
  },[user?.canManageAI])

  const buildHeadersMap=():Record<string,string>=>{
    const out:Record<string,string>={}
    for(const row of headers){
      if(row.key.trim()&&row.value.trim())out[row.key.trim()]=row.value.trim()
    }
    return out
  }

  const handleSaveAi=async(e:React.FormEvent)=>{
    e.preventDefault()
    setBusy('save');setError(null);setMessage(null);setTestResult(null)
    try{
      const saved=await api.saveAiSettings({
        enabled,
        baseUrl:baseUrl.trim(),
        apiKey:apiKey.trim()||undefined,
        model:model.trim(),
        chatPath:chatPath.trim()||'/chat/completions',
        useAiParsing,
        visionEnabled,
        temperature:Number(temperature),
        maxTokens:Number(maxTokens),
        timeoutMs:Math.max(3,Number(timeoutSec))*1000,
        extraHeaders:buildHeadersMap(),
      })
      applyAi(saved)
      await refresh()
      setMessage(saved.configured
        ?`AI provider saved and active (${saved.host} · ${saved.model}).`
        :'AI settings saved (disabled or missing API key).')
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusy(null)
    }
  }

  const handleClearKey=async()=>{
    setBusy('save');setError(null);setMessage(null)
    try{
      const saved=await api.saveAiSettings({clearApiKey:true})
      applyAi(saved)
      await refresh()
      setMessage('Saved API key removed.')
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusy(null)
    }
  }

  const handleResetAi=async()=>{
    setBusy('reset');setError(null);setMessage(null);setTestResult(null)
    try{
      const reset=await api.resetAiSettings()
      applyAi(reset)
      await refresh()
      setMessage('AI settings reset to server environment defaults.')
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusy(null)
    }
  }

  const handleTestAi=async()=>{
    setBusy('test');setError(null);setTestResult(null)
    try{
      const res=await api.testAi({
        baseUrl:baseUrl.trim(),
        apiKey:apiKey.trim()||undefined,
        model:model.trim(),
        chatPath:chatPath.trim()||'/chat/completions',
        extraHeaders:buildHeadersMap(),
      })
      setTestResult({ok:true,text:`Connected to ${res.host} (${res.model}) in ${res.latencyMs}ms — reply: "${res.reply}"`})
    }catch(err){
      setTestResult({ok:false,text:apiError(err)})
    }finally{
      setBusy(null)
    }
  }

  const handleFetchModels=async()=>{
    setBusy('models');setError(null)
    try{
      const list=await api.listAiModels({baseUrl:baseUrl.trim(),apiKey:apiKey.trim()||undefined})
      setModels(list)
      if(list.length>0&&!list.includes(model))setMessage(`Loaded ${list.length} models from provider. Click one below to select.`)
      else if(list.length===0)setError('Provider returned an empty model list. You can still type a model name manually.')
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusy(null)
    }
  }

  const handleLoadDemo=async()=>{
    setBusy('demo');setError(null);setMessage(null)
    try{
      const created=await api.loadDemo()
      setMessage(created.length?`Added ${created.length} demo bills to your workspace.`:'All demo bills are already in your workspace.')
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusy(null)
    }
  }

  const handleLogout=async()=>{
    setBusy('logout')
    await logout()
    navigate('/')
  }

  const handleDeleteAccount=async()=>{
    if(!window.confirm('Delete your account and ALL stored bills permanently? This cannot be undone.'))return
    setBusy('delete');setError(null)
    try{
      await deleteAccount()
      navigate('/')
    }catch(err){
      setError(apiError(err))
      setBusy(null)
    }
  }

  return (
    <div className="workspace-page mx-auto max-w-3xl space-y-6">
      <div className="page-intro">
        <p className="page-kicker">Workspace controls</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">Choose a theme, view AI status and manage your account.</p>
      </div>

      {error&&<div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {message&&(
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0"/>{message}
        </div>
      )}

      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <label htmlFor="theme" className="text-sm font-semibold">Appearance</label>
          <p className="text-xs text-slate-500">Saved in this browser.</p>
        </div>
        <Select id="theme" className="w-44" value={theme} onChange={e=>changeTheme(e.target.value)}>
          <option value="system">Match device</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </Select>
      </Card>

      {user?.canManageAI?<Card className="border-indigo-200/70">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-indigo-600"/>
              NousAI Integration
            </CardTitle>
            <CardDescription>
              These settings affect every workspace on this server. Changing the base URL clears stored credentials.
            </CardDescription>
          </div>
          {ai?.configured
            ?<Badge variant="success">Connected · {ai.host}</Badge>
            :<Badge variant="neutral">Not connected</Badge>}
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveAi} className="space-y-4">
            {/* Presets */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">Quick Presets</div>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map(p=>(
                  <button
                    key={p.label}
                    type="button"
                    onClick={()=>{setApiKey('');setHeaders([]);setBaseUrl(p.baseUrl);setModel(p.model);setChatPath('/chat/completions');setTestResult(null)}}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-semibold text-slate-900">Enable AI Features</div>
                <div className="text-[11px] text-slate-500">Turns on AI extraction, chat assistant, deep analysis, and dispute drafting.</div>
              </div>
              <input
                type="checkbox"
                aria-label="Enable AI features" checked={enabled}
                onChange={e=>setEnabled(e.target.checked)}
                className="h-4 w-4 accent-indigo-600 cursor-pointer"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="ai-baseUrl" className="mb-1 block text-xs font-medium text-slate-700">Base URL</label>
                <Input id="ai-baseUrl"
                  required
                  value={baseUrl}
                  onChange={e=>setBaseUrl(e.target.value)}
                  placeholder="https://api.your-provider.com/v1"
                />
                <p className="mt-1 text-[11px] text-slate-400">HTTPS required for remote providers. HTTP allowed for localhost (e.g., Ollama).</p>
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="ai-apiKey" className="text-xs font-medium text-slate-700">API Key</label>
                  {ai?.hasApiKey&&(
                    <span className="flex items-center gap-2 text-[11px] text-slate-500">
                      Saved: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{ai.apiKeyPreview}</code>
                      <button type="button" onClick={handleClearKey} className="text-rose-600 hover:underline cursor-pointer">Clear</button>
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Input id="ai-apiKey"
                    type={showKey?'text':'password'}
                    value={apiKey}
                    onChange={e=>setApiKey(e.target.value)}
                    placeholder={ai?.hasApiKey?'Leave blank to keep saved key':'Paste your API key (optional for localhost)'}
                    className="pr-10"
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    onClick={()=>setShowKey(!showKey)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Toggle API key visibility"
                  >
                    {showKey?<EyeOff className="h-4 w-4"/>:<Eye className="h-4 w-4"/>}
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="ai-model" className="text-xs font-medium text-slate-700">Model Name</label>
                  <button
                    type="button"
                    onClick={handleFetchModels}
                    disabled={busy!==null}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer disabled:opacity-50"
                  >
                    {busy==='models'?<Loader2 className="h-3 w-3 animate-spin"/>:<RefreshCw className="h-3 w-3"/>}
                    Fetch available models
                  </button>
                </div>
                <Input id="ai-model"
                  required
                  value={model}
                  onChange={e=>setModel(e.target.value)}
                  placeholder="e.g., gpt-4o-mini, deepseek-chat, gemini-2.5-flash"
                />
                {models.length>0&&(
                  <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
                    {models.map(m=>(
                      <button
                        key={m}
                        type="button"
                        onClick={()=>setModel(m)}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${model===m?'bg-indigo-600 text-white':'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-indigo-50'}`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Feature Toggles */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                <input type="checkbox" checked={useAiParsing} onChange={e=>setUseAiParsing(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-600"/>
                <div>
                  <div className="text-xs font-semibold text-slate-900">AI Bill Extraction</div>
                  <div className="text-[11px] text-slate-500">Use AI to parse uploaded bills into charges &amp; categories.</div>
                </div>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                <input type="checkbox" checked={visionEnabled} onChange={e=>setVisionEnabled(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-600"/>
                <div>
                  <div className="text-xs font-semibold text-slate-900">Vision Mode (Images)</div>
                  <div className="text-[11px] text-slate-500">Send PNG/JPG/WebP directly to multimodal models.</div>
                </div>
              </label>
            </div>

            {/* Advanced collapsible */}
            <div className="rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={()=>setShowAdvanced(!showAdvanced)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <span>Advanced options (endpoint path, temperature, timeout, custom headers)</span>
                {showAdvanced?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}
              </button>
              {showAdvanced&&(
                <div className="space-y-3.5 border-t border-slate-200 p-3.5">
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label htmlFor="ai-chatPath" className="mb-1 block text-[11px] font-medium text-slate-600">Chat Path</label>
                      <Input id="ai-chatPath" value={chatPath} onChange={e=>setChatPath(e.target.value)} placeholder="/chat/completions"/>
                    </div>
                    <div>
                      <label htmlFor="ai-temperature" className="mb-1 block text-[11px] font-medium text-slate-600">Temp (0–1.5)</label>
                      <Input id="ai-temperature" type="number" step="0.1" min="0" max="1.5" value={temperature} onChange={e=>setTemperature(Number(e.target.value))}/>
                    </div>
                    <div>
                      <label htmlFor="ai-timeoutSec" className="mb-1 block text-[11px] font-medium text-slate-600">Timeout (s)</label>
                      <Input id="ai-timeoutSec" type="number" min="3" max="120" value={timeoutSec} onChange={e=>setTimeoutSec(Number(e.target.value))}/>
                    </div>
                  </div>
                  <div className="sm:w-1/2">
                    <label htmlFor="ai-maxTokens" className="mb-1 block text-[11px] font-medium text-slate-600">Max Tokens</label>
                    <Input id="ai-maxTokens" type="number" min="200" max="16000" value={maxTokens} onChange={e=>setMaxTokens(Number(e.target.value))}/>
                  </div>

                  {/* Custom Headers */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-[11px] font-medium text-slate-600">Custom HTTP Headers</label>
                      <Button type="button" variant="outline" size="sm" onClick={()=>setHeaders([...headers,{key:'',value:''}])}>
                        <Plus className="h-3 w-3"/>Add Header
                      </Button>
                    </div>
                    {headers.length===0?(
                      <p className="text-[11px] text-slate-400">Optional — e.g. <code>HTTP-Referer</code>, <code>X-Title</code>, or <code>api-key</code>.</p>
                    ):(
                      <div className="space-y-2">
                        {headers.map((row,i)=>(
                          <div key={i} className="flex gap-2">
                            <Input
                              aria-label="Header name" placeholder="Header-Name"
                              value={row.key}
                              onChange={e=>{
                                const next=[...headers];next[i]={...next[i],key:e.target.value};setHeaders(next)
                              }}
                            />
                            <Input
                              aria-label="Header value" type="password" placeholder="Value"
                              value={row.value}
                              onChange={e=>{
                                const next=[...headers];next[i]={...next[i],value:e.target.value};setHeaders(next)
                              }}
                            />
                            <Button type="button" variant="ghost" size="icon" aria-label="Remove header" onClick={()=>setHeaders(headers.filter((_,idx)=>idx!==i))}>
                              <Trash2 className="h-4 w-4 text-slate-400 hover:text-rose-600"/>
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {testResult&&(
              <div className={`rounded-lg border px-3.5 py-2.5 text-xs ${testResult.ok?'border-emerald-200 bg-emerald-50 text-emerald-800':'border-rose-200 bg-rose-50 text-rose-700'}`}>
                {testResult.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleTestAi} disabled={busy!==null}>
                  {busy==='test'?<Loader2 className="h-3.5 w-3.5 animate-spin"/>:<Zap className="h-3.5 w-3.5 text-amber-500"/>}
                  Test Connection
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={handleResetAi} disabled={busy!==null}>
                  <RotateCcw className="h-3.5 w-3.5"/>
                  Reset
                </Button>
              </div>
              <Button type="submit" variant="primary" disabled={busy!==null}>
                {busy==='save'?<Loader2 className="h-4 w-4 animate-spin"/>:<Save className="h-4 w-4"/>}
                Save AI Settings
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>:(
        <Card className="p-5">
          <CardTitle>AI provider</CardTitle>
          <p className="mt-2 text-sm text-slate-600">
            {config?.ai?`${config.host} · ${config.model}. AI analysis is optional for each upload.`:'Local rules are active. The server operator can connect an AI provider.'}
          </p>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>Your active workspace session.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Name</div>
              <div className="mt-0.5 flex items-center gap-2 text-sm font-medium text-slate-900">
                {user?.name}
                {user?.guest&&<Badge variant="warning">Guest</Badge>}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Email</div>
              <div className="mt-0.5 text-sm font-medium text-slate-900">{user?.guest?'Temporary session':user?.email}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={handleLoadDemo} disabled={busy!==null}>
              {busy==='demo'?<Loader2 className="h-3.5 w-3.5 animate-spin"/>:<Sparkles className="h-3.5 w-3.5 text-indigo-600"/>}
              Add Demo Bills
            </Button>
            <Button variant="outline" size="sm" onClick={handleLogout} disabled={busy!==null}>
              <LogOut className="h-3.5 w-3.5"/>
              Sign Out
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-indigo-600"/>
            System Configuration
          </CardTitle>
          <CardDescription>Runtime settings reported by the Smart Bill API.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs text-slate-500">Upload Limit</div>
            <div className="mt-1 text-base font-semibold text-slate-900">{config?.maxMB??10} MB</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs text-slate-500">Data Retention</div>
            <div className="mt-1 text-base font-semibold text-slate-900">{config?.retention??90} days</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs text-slate-500">AI Engine</div>
            <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              {config?.ai
                ?<><Badge variant="success">Active</Badge><span className="truncate text-xs font-normal text-slate-500">{config.host}</span></>
                :<Badge variant="neutral">Local Rules</Badge>}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600"/>
            Privacy &amp; Data Removal
          </CardTitle>
          <CardDescription>Original files are discarded after processing. Extracted text and analysis stay in your workspace until deletion or expiry.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-md text-xs leading-relaxed text-slate-600">
            Deleting your account permanently removes your profile, analyzed bills, line-item charges, anomaly findings, and comparison records.
          </p>
          <Button variant="dangerOutline" size="sm" onClick={handleDeleteAccount} disabled={busy!==null}>
            {busy==='delete'?<Loader2 className="h-3.5 w-3.5 animate-spin"/>:<Trash2 className="h-3.5 w-3.5"/>}
            Delete Account &amp; Data
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
