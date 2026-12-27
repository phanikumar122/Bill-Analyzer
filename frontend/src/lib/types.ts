export type BillType='electricity'|'mobile'|'internet'|'medical'|'other'
export type ChargeCategory='consumption'|'service'|'subscription'|'tax'|'fee'|'credit'|'other'
export type Severity='High'|'Medium'|'Low'|'Informational'

export type User={
  canManageAI:boolean
  id:string
  name:string
  email:string
  guest:boolean
}

export type AppConfig={
  maxMB:number
  retention:number
  ai:boolean
  host:string|null
  model?:string|null
  fallbackConfigured?:boolean
  fallbackHost?:string|null
  fallbackModel?:string|null
}

export type AiSettings={
  enabled:boolean
  configured:boolean
  baseUrl:string
  host:string|null
  hasApiKey:boolean
  apiKeyPreview:string|null
  model:string
  chatPath:string
  visionEnabled:boolean
  useAiParsing:boolean
  temperature:number
  timeoutMs:number
  maxTokens:number
  extraHeaders:Record<string,string>
  source:'env'|'settings'|'none'
}

export type AiSettingsPatch={
  enabled?:boolean
  baseUrl?:string
  apiKey?:string
  clearApiKey?:boolean
  model?:string
  chatPath?:string
  visionEnabled?:boolean
  useAiParsing?:boolean
  temperature?:number
  timeoutMs?:number
  maxTokens?:number
  extraHeaders?:Record<string,string>
}

export type ChatTurn={role:'user'|'assistant',content:string}

export type AgentCitation={
  id:string
  billId:string
  title:string
  provider:string|null
  periodEnd:string|null
  chunkId?:string
  kind?:string
  page?:number
  lineStart?:number
  lineEnd?:number
  snippet?:string
  score?:number
}

export type PolicyCitation={
  id:string
  topic:string
  billType:string
  jurisdiction:string
  source:string
  disclaimer:string
  content:string
  snippet:string
  score:number
  dense?:boolean
}

export type VerificationReport={
  verified:boolean
  explicitCitations:boolean
  validCitations:string[]
  unknownCitations:string[]
  missingInlineCitations:boolean
  citationPrecision:number|null
  numericClaimsChecked:number
  unsupportedNumbers:number[]
  numericFaithfulness:number
}

export type AgentAction={
  id:string
  billId:string
  type:'mark_finding_disputed'|'save_dispute_draft'|'reclassify_charge'|string
  title:string
  reason:string
  payload:Record<string,unknown>
  status:'pending'|'approved'|'dismissed'
  createdAt?:string
  updatedAt?:string
}

export type AgentTraceStep={
  tool:string
  input:Record<string,unknown>
  summary:string
}

export type AgentResponse={
  answer:string
  engine:string
  model:string|null
  providerHost?:string|null
  fallbackUsed?:boolean
  rewrittenQuery?:string|null
  citations:AgentCitation[]
  policyCitations?:PolicyCitation[]
  verification?:VerificationReport
  proposedActions?:AgentAction[]
  trace:AgentTraceStep[]
}

export type DisputeDraft={
  subject:string
  body:string
  keyPoints:string[]
  engine:string
  model:string|null
  citations?:AgentCitation[]
  policyCitations?:PolicyCitation[]
  disclaimer?:string
  verification?:VerificationReport
  trace?:AgentTraceStep[]
  proposedActions?:AgentAction[]
}

export type SavedDispute={
  id:string
  findingId?:string|null
  findingTitle?:string|null
  subject:string
  body:string
  tone:string
  savedAt:string
}

export type KnowledgeResponse={
  disclaimer:string
  items:Array<{
    id:string
    topic?:string
    billType:string
    jurisdiction?:string
    source?:string
    content:string
    snippet?:string
  }>
  stats:{
    vectorModel:string
    denseModel:string|null
    knowledgeChunks:number
    billChunks:number
    denseIndexedChunks:number
  }
}

export type Charge={
  id:string
  description:string
  originalDescription:string
  amount:number|null
  category:ChargeCategory
  explanation:string
  confidence:number
}

export type Finding={
  id:string
  chargeId:string|null
  type:string
  severity:Severity
  title:string
  description:string
  evidence:string
  recommendation:string
  amount:number|null
  status?:'open'|'disputed'|'resolved'|string
}

export type Summary={
  main:number|null
  tax:number|null
  fees:number|null
  computed:number|null
  previousId:string|null
  change:number|null
  observations:string[]
  steps:string[]
}

export type Bill={
  id:string
  userId:string
  originalFilename:string
  createdAt:string
  billType:BillType
  provider:string|null
  customer:{name:string|null,accountNumber:string|null}
  billingPeriodStart:string|null
  billingPeriodEnd:string|null
  dueDate:string|null
  currency:string|null
  totalAmount:number|null
  extractedText:string
  extractionStatus:string
  extractionWarnings:string[]
  demo:boolean
  charges:Charge[]
  anomalies:Finding[]
  disputes?:SavedDispute[]
  analysis:{
    id:string
    aiProvider:string
    model:string|null
    analysisStatus:string
    summary:Summary
  }
}

export type BillListItem=Omit<Bill,'extractedText'|'customer'>

export type ComparisonLineChange={
  description:string
  previousAmount:number|null
  currentAmount:number|null
  delta:number|null
  percentChange:number|null
  status:'increased'|'decreased'|'added'|'removed'|'unchanged'|'unknown'
}

export type ComparisonResponse={
  comparison:{
    previousId:string
    previousPeriodEnd:string|null
    previousTotal:number|null
    currentTotal:number|null
    absoluteChange:number|null
    percentChange:number|null
    lineChanges:ComparisonLineChange[]
  }|null
  previous:{
    id:string
    provider:string|null
    billType:BillType
    billingPeriodStart:string|null
    billingPeriodEnd:string|null
    totalAmount:number|null
    currency:string|null
    originalFilename:string
  }|null
  candidates:Array<{
    id:string
    provider:string|null
    billingPeriodEnd:string|null
    totalAmount:number|null
    currency:string|null
  }>
}

export type Insights={
  totalBills:number
  demo:boolean
  includedBills:number
  totalSpend:number|null
  primaryCurrency:string|null
  currencies:string[]
  flaggedAmount:number|null
  totalAnomalies:number
  severityCounts:Record<Severity,number>
  byType:Array<{billType:BillType,total:number,count:number}>
  monthly:Array<{month:string,total:number,count:number}>
  recentAnomalies:Array<{
    billId:string
    provider:string|null
    billType:BillType
    currency:string|null
    id:string
    severity:Severity
    title:string
    amount:number|null
    type:string
  }>
  needsReviewCount:number
}

export type EditableBillFields={
  billType:BillType
  provider:string|null
  customer:{name:string|null,accountNumber:string|null}
  billingPeriodStart:string|null
  billingPeriodEnd:string|null
  dueDate:string|null
  currency:string|null
  totalAmount:number|null
  charges:Array<{
    description:string
    originalDescription:string
    amount:number|null
    category:ChargeCategory
    explanation:string|null
    confidence:number
  }>
  extractionWarnings:string[]
}
