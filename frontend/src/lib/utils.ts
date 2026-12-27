import {clsx,type ClassValue} from 'clsx'
import {twMerge} from 'tailwind-merge'
import type {BillType,ChargeCategory,Severity} from './types'

export function cn(...inputs:ClassValue[]){
  return twMerge(clsx(inputs))
}

export function formatMoney(amount:number|null|undefined,currency?:string|null):string{
  if(amount===null||amount===undefined||Number.isNaN(amount))return '—'
  if(!currency||!/^[A-Z]{3}$/.test(currency))return `${amount.toFixed(2)} (currency unknown)`
  const code=currency
  try{
    return new Intl.NumberFormat('en-US',{
      style:'currency',
      currency:code,
      minimumFractionDigits:2,
      maximumFractionDigits:2,
    }).format(amount)
  }catch{
    return `${code} ${amount.toFixed(2)}`
  }
}

export function formatDate(date:string|null|undefined):string{
  if(!date)return '—'
  const d=new Date(date.length===10?`${date}T00:00:00Z`:date)
  if(Number.isNaN(d.getTime()))return date
  return new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(d)
}

export function formatMonth(monthKey:string):string{
  const [y,m]=monthKey.split('-')
  if(!y||!m)return monthKey
  const d=new Date(Date.UTC(Number(y),Number(m)-1,1))
  if(Number.isNaN(d.getTime()))return monthKey
  return new Intl.DateTimeFormat('en-US',{month:'short',year:'2-digit',timeZone:'UTC'}).format(d)
}

export const BILL_TYPE_LABELS:Record<BillType,string>={
  electricity:'Electricity',
  mobile:'Mobile',
  internet:'Internet',
  medical:'Medical',
  other:'Other',
}

export const CATEGORY_LABELS:Record<ChargeCategory,string>={
  consumption:'Consumption',
  service:'Service',
  subscription:'Subscription',
  tax:'Tax / Duty',
  fee:'Fee',
  credit:'Credit',
  other:'Other',
}

export const SEVERITY_STYLES:Record<Severity,{badge:string,dot:string,border:string,bg:string}>={
  High:{
    badge:'bg-rose-50 text-rose-700 border-rose-200',
    dot:'bg-rose-500',
    border:'border-rose-200',
    bg:'bg-rose-50/40',
  },
  Medium:{
    badge:'bg-amber-50 text-amber-800 border-amber-200',
    dot:'bg-amber-500',
    border:'border-amber-200',
    bg:'bg-amber-50/40',
  },
  Low:{
    badge:'bg-sky-50 text-sky-700 border-sky-200',
    dot:'bg-sky-500',
    border:'border-sky-200',
    bg:'bg-sky-50/30',
  },
  Informational:{
    badge:'bg-slate-100 text-slate-700 border-slate-200',
    dot:'bg-slate-400',
    border:'border-slate-200',
    bg:'bg-slate-50/60',
  },
}
