import {useEffect,useRef,useState} from 'react'
import {useNavigate} from 'react-router'
import {FileText,FileUp,Loader2,ShieldCheck,Sparkles,Type,UploadCloud} from 'lucide-react'
import {useAuth} from '../context/AuthContext'
import {api,apiError} from '../lib/api'
import type {BillType} from '../lib/types'
import {BILL_TYPE_LABELS,cn} from '../lib/utils'
import {Button} from '../components/ui/button'
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from '../components/ui/card'
import {Input,Select,Textarea} from '../components/ui/input'

const ACCEPTED='.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp'

const SAMPLE_TEXT=`DEMO DATA
Provider: Horizon Power
Electricity Bill
Customer: Alex Morgan
Account: 76543821
Billing period: 2026-06-01 to 2026-06-30
Due date: 2026-07-14
Energy Charges              INR 1050.00
Fixed Charges               INR  160.00
Fuel Adjustment Charges     INR   85.00
Service Fee                 INR   75.00
Service Fee                 INR   75.00
Electricity Duty            INR  205.00
Total Due                   INR 1650.00`

export function Upload(){
  const {config}=useAuth()
  const navigate=useNavigate()
  const inputRef=useRef<HTMLInputElement>(null)
  const [tab,setTab]=useState<'file'|'text'>('file')
  const [drag,setDrag]=useState(false)
  const [file,setFile]=useState<File|null>(null)
  const [progress,setProgress]=useState(0)
  const [text,setText]=useState('')
  const [filename,setFilename]=useState('my-bill.txt')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string|null>(null)

  const [billType,setBillType]=useState<BillType|''>('')
  const [useAI,setUseAI]=useState(false)
  const [preview,setPreview]=useState('')
  const options={billType:billType||undefined,useAI:Boolean(useAI&&config?.ai)}
  useEffect(()=>{
    if(!file){setPreview('');return}
    const url=URL.createObjectURL(file)
    setPreview(url)
    return ()=>URL.revokeObjectURL(url)
  },[file])

  const maxMB=config?.maxMB??10

  const selectFile=(f:File|null)=>{
    setError(null)
    if(!f||busy)return
    setFile(null)
    setProgress(0)
    const types:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',pdf:'application/pdf'}
    if(!f.size||types[f.name.split('.').pop()?.toLowerCase()??'']!==f.type){
      setError('Select a non-empty PDF, PNG, JPEG or WebP with a matching extension.')
      return
    }
    if(f.size>maxMB*1024*1024){
      setError(`File exceeds the ${maxMB} MB upload limit.`)
      return
    }
    setFile(f)
  }

  const handleUpload=async()=>{
    if(!file)return
    setBusy(true)
    setError(null)
    setProgress(0)
    try{
      const bill=await api.uploadBill(file,options,setProgress)
      navigate(`/bills/${bill.id}`)
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusy(false)
    }
  }

  const handleTextSubmit=async(e:React.FormEvent)=>{
    e.preventDefault()
    setBusy(true)
    setError(null)
    try{
      const bill=await api.submitTextBill({...options,demo:text.trim()===SAMPLE_TEXT,text,filename:filename.trim()||'pasted-bill.txt'})
      navigate(`/bills/${bill.id}`)
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusy(false)
    }
  }

  const handleSampleImage=async()=>{
    setBusy(true)
    setError(null)
    try{
      const res=await fetch('/samples/electricity.png')
      if(!res.ok)throw new Error('Sample unavailable. Try pasting the example instead.')
      const blob=await res.blob()
      const sampleFile=new File([blob],'electricity.png',{type:'image/png'})
      const bill=await api.uploadBill(sampleFile,{demo:true},setProgress)
      navigate(`/bills/${bill.id}`)
    }catch(err){
      setError(apiError(err))
    }finally{
      setBusy(false)
    }
  }

  return (
    <div className="upload-area workspace-page mx-auto max-w-3xl space-y-6">
      <div className="page-intro">
        <p className="page-kicker">New analysis</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Analyze a Bill</h1>
        <p className="mt-1 text-sm text-slate-500">
          Choose a file or paste your statement to see a breakdown of each charge.
        </p>
      </div>

      {/* Mode switcher */}
      <div className="input-method inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
        <button
          type="button"
          aria-pressed={tab==='file'}
          disabled={busy} onClick={()=>{setTab('file');setError(null)}}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all cursor-pointer',
            tab==='file'?'bg-slate-900 text-white shadow-2xs':'text-slate-600 hover:text-slate-900',
          )}
        >
          <FileUp className="h-4 w-4"/>
          Upload file
        </button>
        <button
          type="button"
          aria-pressed={tab==='text'}
          disabled={busy} onClick={()=>{setTab('text');setError(null)}}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all cursor-pointer',
            tab==='text'?'bg-slate-900 text-white shadow-2xs':'text-slate-600 hover:text-slate-900',
          )}
        >
          <Type className="h-4 w-4"/>
          Paste bill text
        </button>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Bill category
          <Select disabled={busy} className="mt-1 max-w-sm" value={billType} onChange={e=>setBillType(e.target.value as BillType|'')}>
            <option value="">Detect automatically</option>
            {Object.entries(BILL_TYPE_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </Select>
        </label>
        {config?.ai?(
          <label className="flex items-start gap-2 text-sm text-slate-600">
            <input type="checkbox" className="mt-1" checked={useAI} disabled={busy} onChange={e=>setUseAI(e.target.checked)}/>
            <span>Use NousAI for this bill. Extracted bill text is sent to {config.host} for parsing. Leave unchecked for local analysis.</span>
          </label>
        ):<p className="text-xs text-slate-600">Local analysis · No external AI provider required</p>}
      </div>

      {error&&(
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {tab==='file'?(
        <Card>
          <CardHeader>
            <CardTitle>Upload a statement</CardTitle>
            <CardDescription>Supports PDF (up to 8 pages), PNG, JPEG, or WebP up to {maxMB} MB.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <button type="button" disabled={busy}
              onDragOver={e=>{e.preventDefault();setDrag(true)}}
              onDragLeave={()=>setDrag(false)}
              onDrop={e=>{
                e.preventDefault()
                setDrag(false)
                selectFile(e.dataTransfer.files?.[0]??null)
              }}
              onClick={()=>inputRef.current?.click()}
              className={cn(
                'flex w-full cursor-pointer flex-col items-center justify-center dropzone rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors',
                drag&&'dragging',
              )}
            >
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200">
                <UploadCloud className="h-6 w-6"/>
              </span>
              {file?(
                <>
                  <span className="text-sm font-semibold text-slate-900">{file.name}</span>
                  <span className="mt-1 text-xs text-slate-500">
                    {(file.size/1024/1024).toFixed(2)} MB · Click to replace file
                  </span>
                </>
              ):(
                <>
                  <span className="text-sm font-semibold text-slate-900">Drop your bill here, or browse files</span>
                  <span className="mt-1 text-xs text-slate-500">PDF, PNG, JPG, WebP</span>
                </>
              )}
            </button>
            <input ref={inputRef} className="hidden" type="file" accept={ACCEPTED} aria-label="Select bill file"
              onChange={e=>{selectFile(e.target.files?.[0]??null);e.target.value=''}}/>
            {file&&preview&&(
              <div className="space-y-2">
                {file.type==='application/pdf'?
                  <a href={preview} target="_blank" rel="noopener noreferrer" className="text-sm text-indigo-700 underline">Preview PDF in a new tab</a>:
                  <img src={preview} alt="Selected bill preview" width={640} height={240} className="h-60 w-full rounded-lg bg-slate-50 object-contain"/>}
                <Button className="block" variant="outline" size="sm" disabled={busy} onClick={()=>setFile(null)}>Remove file</Button>
              </div>
            )}

            {busy&&progress>0&&(
              <div role="status" className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{progress<100?'Uploading…':'Extracting & analyzing charges…'}</span>
                  <span className="tabular-nums">{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-indigo-600 transition-all" style={{width:`${progress}%`}}/>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" size="sm" onClick={handleSampleImage} disabled={busy}>
                <Sparkles className="h-3.5 w-3.5 text-indigo-600"/>
                Try a sample bill
              </Button>
              <Button variant="primary" onClick={handleUpload} disabled={!file||busy}>
                {busy?<Loader2 className="h-4 w-4 animate-spin"/>:<FileText className="h-4 w-4"/>}
                {busy?'Analyzing…':'Extract & Analyze'}
              </Button>
            </div>
          </CardContent>
        </Card>
      ):(
        <Card>
          <CardHeader>
            <CardTitle>Paste Raw Statement Text</CardTitle>
            <CardDescription>Paste the provider, billing period, charges and total from an email or PDF.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleTextSubmit} className="space-y-4">
              <div>
                <label htmlFor="filename" className="mb-1 block text-xs font-medium text-slate-700">Statement label</label>
                <Input id="filename" maxLength={180} value={filename} onChange={e=>setFilename(e.target.value)} placeholder="e.g., electric-july-2026.txt"/>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="statement" className="text-xs font-medium text-slate-700">Bill text</label>
                  <button
                    type="button"
                    onClick={()=>{setText(SAMPLE_TEXT);setFilename('electricity-sample.txt')}}
                    className="text-xs font-medium underline underline-offset-4"
                  >
                    Insert sample electricity bill
                  </button>
                </div>
                <Textarea id="statement" maxLength={100000}
                  required
                  rows={12}
                  value={text}
                  onChange={e=>setText(e.target.value)}
                  className="font-mono text-xs leading-relaxed"
                  placeholder={'Provider: Horizon Power\nBilling period: 2026-06-01 to 2026-06-30\nDue date: 2026-07-14\nEnergy Charges INR 1050.00\nTotal Due INR 1050.00'}
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" variant="primary" disabled={busy||text.trim().length<10}>
                  {busy?<Loader2 className="h-4 w-4 animate-spin"/>:<Sparkles className="h-4 w-4"/>}
                  {busy?'Analyzing…':'Analyze Text'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/>
        <div>
          <span className="font-semibold text-slate-900">How we handle your files</span> We discard the original file after extracting the text. Extracted text and analysis are saved for up to {config?.retention??90} days. You can delete them in History.
        </div>
      </div>
    </div>
  )
}
