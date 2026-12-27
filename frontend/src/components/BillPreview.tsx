import { useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Copy,
  HeartPulse,
  Smartphone,
  Wifi,
  Zap,
} from 'lucide-react'
import { formatMoney } from '../lib/utils'

const examples = [
  {
    provider: 'Horizon Power',
    type: 'Electricity',
    Icon: Zap,
    total: 1650,
    items: [
      ['Energy usage', 1050],
      ['Fixed charges', 160],
      ['Fuel adjustment', 85],
      ['Electricity duty', 205],
      ['Service fees', 150],
    ],
    finding: 'Possible duplicate fee',
    detail:
      'Two service fees of ₹75 each appear on this bill. May had just one. Ask what the second fee covers.',
    note: 'Service fee of ₹75 appears twice.',
  },
  {
    provider: 'Nimbus Mobile',
    type: 'Mobile',
    Icon: Smartphone,
    total: 705.64,
    items: [
      ['Monthly plan', 499],
      ['Streaming', 99],
      ['GST', 107.64],
    ],
    finding: 'Review subscription',
    detail:
      'Check whether streaming is part of your plan or a separate add-on. Ask about cancellation if you no longer use it.',
    note: 'Streaming adds ₹99 to your plan.',
  },
  {
    provider: 'Nova Fiber',
    type: 'Internet',
    Icon: Wifi,
    total: 1118.64,
    items: [
      ['Monthly plan', 849],
      ['Router rental', 99],
      ['GST', 170.64],
      ['Late fee', 100],
      ['Discount', -100],
    ],
    finding: 'Check the late fee',
    detail:
      'Compare your payment receipt with the previous due date. Ask the provider to review the charge if you paid on time.',
    note: 'This bill includes a ₹100 late fee.',
  },
  {
    provider: 'Cedar Clinic',
    type: 'Medical',
    Icon: HeartPulse,
    total: 930,
    items: [
      ['Consultation', 750],
      ['Lab test', 480],
      ['Insurance credit', -300],
    ],
    finding: 'Insurance credit applied',
    detail: 'The consultation and test cost ₹1,230 together. The ₹300 credit reduces your balance to ₹930.',
    note: 'Insurance covered ₹300 of your visit.',
  },
] as const
const colors = ['var(--ink)', 'var(--rule)', 'var(--yellow)', 'var(--muted)', 'var(--line)']

export function BillPreview() {
  const [index, setIndex] = useState(0)
  const bill = examples[index]
  const step = (direction: number) => setIndex((i) => (i + examples.length + direction) % examples.length)
  const subtotal = bill.items.reduce<number>((sum, [, amount]) => sum + Math.max(0, amount), 0)
  let position = 0
  return (
    <section aria-label="Sample bill analysis" className="preview">
      <div className="preview-top">
        <span className="preview-provider">
          <span className="provider-icon">
            <bill.Icon size={23} strokeWidth={2.2} />
          </span>
          <span aria-live="polite">
            <strong>{bill.provider}</strong>
            <small>{bill.type} · June 2026</small>
          </span>
        </span>
        <div className="switch-bill">
          <button aria-label="Previous sample bill" onClick={() => step(-1)}>
            <ChevronLeft size={17} />
          </button>
          <button aria-label="Next sample bill" onClick={() => step(1)}>
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div className="preview-body" key={index}>
        <div className="due-caption">
          Total amount due <span>Demo data</span>
        </div>
        <div className="preview-amount">
          {formatMoney(bill.total, 'INR')}
          {index === 0 && (
            <small>
              <ArrowUpRight size={14} strokeWidth={2.5} />
              17.9% vs May
            </small>
          )}
        </div>
        <div className="bill-figure">
          <svg aria-hidden="true" viewBox="0 0 128 128">
            {bill.items.map(([title, value], i) => {
              if (value <= 0) return null
              const percent = (value / subtotal) * 100
              const start = position
              position += percent
              return (
                <circle
                  key={title}
                  cx="64"
                  cy="64"
                  r="54"
                  stroke={colors[i]}
                  strokeWidth="17"
                  fill="none"
                  pathLength="100"
                  strokeDasharray={`${percent - 0.7} ${100 - percent + 0.7}`}
                  strokeDashoffset={-start}
                  transform="rotate(-90 64 64)"
                />
              )
            })}
          </svg>
          <ul>
            {bill.items.map(([title, value], i) => (
              <li key={title}>
                <span style={{ background: value < 0 ? 'transparent' : colors[i] }} />
                {title}
                <b>{formatMoney(value, 'INR').replace(/\.00$/, '')}</b>
              </li>
            ))}
          </ul>
        </div>
        <details className={index === 3 ? 'credit' : ''}>
          <summary>
            {index === 3 ? <CircleCheck size={19} /> : <Copy size={18} />}
            <span>
              <strong>{bill.finding}</strong>
              <small>{bill.note}</small>
            </span>
            <ChevronDown className="expand" size={17} />
          </summary>
          <p>{bill.detail}</p>
        </details>
      </div>
    </section>
  )
}
