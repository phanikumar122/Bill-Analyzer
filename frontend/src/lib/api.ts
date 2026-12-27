import axios from 'axios'
import type {AgentAction,AgentResponse,AiSettings,AiSettingsPatch,AppConfig,Bill,BillListItem,ChatTurn,ComparisonResponse,DisputeDraft,EditableBillFields,Insights,KnowledgeResponse,User} from './types'

const client=axios.create({
  baseURL:'/api',
  withCredentials:true,
  timeout:180000,
})

export function apiError(err:unknown):string{
  if(axios.isAxiosError(err)){
    const msg=err.response?.data?.error
    if(typeof msg==='string'&&msg)return msg
    if(err.code==='ECONNABORTED')return 'The request timed out. Please try again.'
    if(!err.response)return 'Unable to reach the server. Check that the backend API is running.'
  }
  return err instanceof Error?err.message:'Something went wrong. Please try again.'
}

type Options={billType?:Bill['billType'],useAI?:boolean,demo?:boolean}

export const api={
  config:async()=>(await client.get<AppConfig>('/config')).data,

  me:async()=>(await client.get<{user:User}>('/auth/me')).data.user,
  register:async(data:{name:string,email:string,password:string})=>(await client.post<{user:User}>('/auth/register',data)).data.user,
  login:async(data:{email:string,password:string})=>(await client.post<{user:User}>('/auth/login',data)).data.user,
  guest:async(demo=true)=>(await client.post<{user:User}>('/auth/guest',{demo})).data.user,
  logout:async()=>{await client.post('/auth/logout')},
  deleteAccount:async()=>{await client.delete('/auth/me')},

  listBills:async(params?:{billType?:string,q?:string})=>(await client.get<BillListItem[]>('/bills',{params})).data,
  getBill:async(id:string)=>(await client.get<Bill>(`/bills/${id}`)).data,
  uploadBill:async(file:File,options:Options,onProgress?:(pct:number)=>void)=>{
    const fd=new FormData()
    for(const [key,value] of Object.entries(options))if(value!==undefined)fd.append(key,String(value))
    fd.append('file',file)
    return (await client.post<Bill>('/bills/upload',fd,{
      onUploadProgress:e=>{
        if(onProgress&&e.total)onProgress(Math.round((e.loaded/e.total)*100))
      },
    })).data
  },
  submitTextBill:async(data:Options & {text:string,filename?:string})=>(await client.post<Bill>('/bills/text',data)).data,
  loadDemo:async()=>(await client.post<Bill[]>('/bills/demo')).data,
  updateBill:async(id:string,fields:EditableBillFields)=>(await client.patch<Bill>(`/bills/${id}`,fields)).data,
  reanalyzeBill:async(id:string,useAI:boolean)=>(await client.post<Bill>(`/bills/${id}/reanalyze`,{useAI})).data,
  deleteBill:async(id:string)=>{await client.delete(`/bills/${id}`)},
  compareBill:async(id:string,previousId?:string)=>(await client.get<ComparisonResponse>(`/bills/${id}/compare`,{params:previousId?{previousId}:undefined})).data,
  insights:async(params:{scope?:string,currency?:string})=>(await client.get<Insights>('/insights',{params})).data,
  reportUrl:(id:string)=>`/api/bills/${id}/report.pdf`,

  getAiSettings:async()=>(await client.get<AiSettings>('/ai/settings')).data,
  saveAiSettings:async(patch:AiSettingsPatch)=>(await client.put<AiSettings>('/ai/settings',patch)).data,
  resetAiSettings:async()=>(await client.delete<AiSettings>('/ai/settings')).data,
  testAi:async(draft?:Partial<AiSettingsPatch>)=>(await client.post<{ok:boolean,host:string,model:string,latencyMs:number,reply:string}>('/ai/test',draft??{})).data,
  listAiModels:async(draft?:{baseUrl?:string,apiKey?:string})=>(await client.post<{models:string[]}>('/ai/models',draft??{})).data.models,
  chatGlobal:async(question:string,history:ChatTurn[])=>(await client.post<AgentResponse>('/ai/chat',{question,history})).data,
  chatBill:async(id:string,question:string,history:ChatTurn[])=>(await client.post<AgentResponse>(`/bills/${id}/chat`,{question,history})).data,
  downloadFineTuneDataset:async()=>{
    const response=await client.get<Blob>('/ai/fine-tune/dataset',{responseType:'blob'})
    const url=URL.createObjectURL(response.data)
    const anchor=document.createElement('a')
    anchor.href=url
    anchor.download='smart-bill-training.jsonl'
    anchor.click()
    URL.revokeObjectURL(url)
  },
  draftDispute:async(id:string,payload:{anomalyId?:string|null,tone:'polite'|'firm'|'formal'})=>(await client.post<DisputeDraft>(`/bills/${id}/dispute`,payload)).data,
  knowledge:async(params?:{q?:string,billType?:string,limit?:number})=>(await client.get<KnowledgeResponse>('/knowledge',{params})).data,
  listActions:async(params?:{billId?:string,status?:string})=>(await client.get<AgentAction[]>('/actions',{params})).data,
  approveAction:async(id:string)=>(await client.post<{action:AgentAction,bill:Bill|null}>(`/actions/${id}/approve`)).data,
  dismissAction:async(id:string)=>(await client.post<{action:AgentAction,bill:Bill|null}>(`/actions/${id}/dismiss`)).data,
}
