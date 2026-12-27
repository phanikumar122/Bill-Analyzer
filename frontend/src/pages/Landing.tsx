import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowRight,
  ChartNoAxesCombined,
  FileUp,
  HeartPulse,
  Loader2,
  LockKeyhole,
  Menu,
  Play,
  ScanText,
  ShieldCheck,
  Smartphone,
  Upload,
  Wifi,
  X,
  Zap,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiError } from '../lib/api'
import { Brand } from '../components/Brand'
import { BillPreview } from '../components/BillPreview'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import './landing.css'

const steps = [
  [
    FileUp,
    'Upload your bill',
    'Choose a PDF, photo or screenshot. You can also paste the text from a statement.',
  ],
  [
    ScanText,
    'Review each charge',
    'See what each fee means, check repeated items and correct any details we missed.',
  ],
  [
    ChartNoAxesCombined,
    'Compare and export',
    'See which charges changed since last month and download a report for your provider.',
  ],
] as const

export function Landing() {
  const { login, register, startGuest } = useAuth()
  const navigate = useNavigate()
  const dialog = useRef<HTMLDialogElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState(false)
  const [signup, setSignup] = useState(false)
  const [busy, setBusy] = useState<'form' | 'demo' | 'upload' | null>(null)
  const [error, setError] = useState('')
  const [authError, setAuthError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  function fieldProps(name: string) {
    return {
      name,
      'aria-invalid': Boolean(fieldErrors[name]),
      'aria-describedby': fieldErrors[name] ? `error-${name}` : undefined,
      onChange: () => {
        if (fieldErrors[name]) setFieldErrors((previous) => ({ ...previous, [name]: '' }))
        if (authError) setAuthError('')
      },
    }
  }

  function fieldError(name: string) {
    return (
      fieldErrors[name] && (
        <span id={`error-${name}`} className="field-error">
          {fieldErrors[name]}
        </span>
      )
    )
  }

  function openAuth(registering: boolean) {
    setMenu(false)
    setAuthError('')
    setFieldErrors({})
    setSignup(registering)
    dialog.current?.showModal()
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    const data = new FormData(form)
    const email = String(data.get('email')).trim()
    const password = String(data.get('password'))
    setAuthError('')
    const errors: Record<string, string> = {}
    if (signup && !String(data.get('name')).trim()) errors.name = 'Enter your full name.'
    if (!email || form.querySelector<HTMLInputElement>('[name=email]')?.validity.typeMismatch) {
      errors.email = 'Enter an email address such as name@example.com.'
    }
    if (!password) errors.password = 'Enter your password.'
    else if (signup && password.length < 8) errors.password = 'Use at least 8 characters.'
    setFieldErrors(errors)
    const first = Object.keys(errors)[0]
    if (first) {
      form.querySelector<HTMLInputElement>(`[name=${first}]`)?.focus()
      return
    }
    setBusy('form')
    try {
      if (signup) await register(String(data.get('name')).trim(), email, password)
      else await login(email, password)
      navigate('/dashboard')
    } catch (err) {
      setAuthError(apiError(err))
    } finally {
      setBusy(null)
    }
  }
  async function guest(demo: boolean) {
    setBusy(demo ? 'demo' : 'upload')
    setError('')
    try {
      await startGuest(demo)
      navigate(demo ? '/dashboard' : '/upload')
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="landing" id="top">
      <a className="sr-only focus:not-sr-only" href="#content">
        Skip to content
      </a>
      <header
        className="site-head"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMenu(false)
        }}
        onKeyDown={(event) => {
          if (menu && event.key === 'Escape') {
            setMenu(false)
            menuButton.current?.focus()
          }
        }}
      >
        <div className="wrap">
          <a href="#top">
            <Brand />
          </a>
          <button
            ref={menuButton}
            className="menu-button"
            aria-label="Menu"
            aria-controls="site-links"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
          <nav
            id="site-links"
            aria-label="Main"
            className={menu ? 'open' : ''}
            onClick={() => setMenu(false)}
          >
            <a href="#guide">How it works</a>
            <a href="#types">Bill types</a>
            <a href="#privacy">Privacy</a>
          </nav>
          <div className="site-actions">
            <button onClick={() => openAuth(false)} disabled={!!busy}>
              Sign in
            </button>
            <Button
              variant="default"
              className="hidden sm:inline-flex"
              disabled={!!busy}
              onClick={() => openAuth(true)}
            >
              Get started <ArrowRight size={16} />
            </Button>
          </div>
        </div>
      </header>
      <main id="content">
        <section className="hero">
          <div className="wrap hero-grid">
            <div className="intro">
              <h1>
                Read your bill.
                <br />
                Spot extra fees.
              </h1>
              <p>
                Get a plain-language breakdown of each charge, check for duplicates and see what changed since
                last month.
              </p>
              <div className="hero-actions">
                <Button variant="primary" size="lg" onClick={() => guest(false)} disabled={!!busy}>
                  {busy === 'upload' ? <Loader2 className="animate-spin" /> : <Upload />}Upload bill
                </Button>
                <Button variant="outline" size="lg" onClick={() => guest(true)} disabled={!!busy}>
                  {busy === 'demo' ? <Loader2 className="animate-spin" /> : <Play />}Try demo
                </Button>
              </div>
              {error && (
                <p role="alert" className="mt-4 text-sm font-semibold">
                  {error}
                </p>
              )}
              <div className="privacy-line">
                <LockKeyhole size={15} />
                No sign-up required. Private by default.
              </div>
            </div>
            <img className="mascot" src="/receipt.svg" width="590" height="560" alt="" />
          </div>
        </section>
        <section id="types" aria-label="Supported bills">
          <div className="wrap">
            <h2>Works with</h2>
            {(
              [
                [Zap, 'Electricity'],
                [Smartphone, 'Mobile'],
                [Wifi, 'Internet'],
                [HeartPulse, 'Medical'],
              ] as const
            ).map(([Icon, label]) => (
              <div key={label}>
                <Icon aria-hidden="true" />
                {label}
              </div>
            ))}
          </div>
        </section>
        <section id="guide" className="wrap">
          <div className="guide-copy">
            <p className="section-kicker">From statement to clarity</p>
            <h2>How it works</h2>
            <p className="guide-lede">A focused review flow that turns a dense statement into a decision you can act on.</p>
            <ol>
              {steps.map(([Icon, title, text], index) => (
                <li key={title}>
                  <span className="step-index">0{index + 1}</span>
                  <span className="step-icon"><Icon size={21} /></span>
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="guide-preview">
            <p className="preview-label">Live sample review</p>
            <BillPreview />
          </div>
        </section>
        <section id="privacy" className="wrap">
          <ShieldCheck size={32} />
          <div>
            <h2>Your bills stay private</h2>
            <p>
              We discard the original file after processing. Extracted text and findings stay in your
              workspace until you delete them or they expire. Guest access lasts 24 hours. Analysis runs on
              this server unless you choose to share data with an external AI provider.
            </p>
          </div>
        </section>
      </main>
      <footer className="wrap">
        <Brand />
        <a href="#top">Back to top ↑</a>
      </footer>
      <dialog
        ref={dialog}
        className="auth"
        aria-labelledby="auth-title"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
        onClose={() => dialog.current?.querySelector('form')?.reset()}
      >
        <div>
          <div className="flex items-center justify-between">
            <Brand />
            <Button size="icon" variant="ghost" aria-label="Close" onClick={() => dialog.current?.close()}>
              <X size={18} />
            </Button>
          </div>
          <h2 id="auth-title">{signup ? 'Create your account' : 'Welcome back'}</h2>
          <p className="text-sm text-slate-600">
            {signup ? 'Save your bills and compare them over time.' : 'Sign in to open your saved bills.'}
          </p>
          <form
            noValidate
            onSubmit={submit}
            aria-busy={busy === 'form'}
            className="mt-6 space-y-4 text-sm font-medium"
          >
            {signup && (
              <label>
                Full name
                <Input {...fieldProps('name')} required maxLength={120} autoComplete="name" />
                {fieldError('name')}
              </label>
            )}
            <label>
              Email address
              <Input {...fieldProps('email')} type="email" required maxLength={180} autoComplete="username" />
              {fieldError('email')}
            </label>
            <label>
              Password
              <Input
                key={String(signup)}
                {...fieldProps('password')}
                type="password"
                required
                minLength={signup ? 8 : 1}
                maxLength={128}
                autoComplete={signup ? 'new-password' : 'current-password'}
                placeholder={signup ? 'At least 8 characters' : ''}
              />
              {fieldError('password')}
            </label>
            {(authError || Object.values(fieldErrors).some(Boolean)) && (
              <p role="alert" className="auth-feedback">
                {authError || 'Check the highlighted fields and try again.'}
              </p>
            )}
            <Button className="w-full" variant="primary" size="lg" disabled={!!busy}>
              {busy === 'form' ? (
                <>
                  <Loader2 className="animate-spin" />
                  {signup ? 'Creating account…' : 'Signing in…'}
                </>
              ) : signup ? (
                'Create account'
              ) : (
                'Sign in'
              )}
            </Button>
          </form>
          <p className="mt-5 text-center text-sm text-slate-600">
            {signup ? 'Already registered?' : 'New here?'}{' '}
            <button
              className="font-semibold underline underline-offset-4"
              disabled={!!busy}
              onClick={() => {
                setSignup(!signup)
                setAuthError('')
                setFieldErrors({})
              }}
            >
              {signup ? 'Sign in' : 'Create account'}
            </button>
          </p>
        </div>
      </dialog>
    </div>
  )
}
