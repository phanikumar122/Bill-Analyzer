import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Link,NavLink,useNavigate} from 'react-router'
import {FileText,LayoutDashboard,LogOut,Menu,Settings,Sparkles,UploadCloud,X} from 'lucide-react'
import {useAuth} from '../context/AuthContext'
import {Brand} from './Brand'
import {Button} from './ui/button'
import {apiError} from '../lib/api'
import './workspace.css'

const NAV=[
  {to:'/dashboard',label:'Dashboard',icon:LayoutDashboard},
  {to:'/upload',label:'Analyze Bill',icon:UploadCloud},
  {to:'/bills',label:'History',icon:FileText},
  {to:'/assistant',label:'Ask AI',icon:Sparkles},
  {to:'/settings',label:'Settings',icon:Settings},
]

export function Layout({children}:{children:ReactNode}){
  const {user,logout}=useAuth()
  const navigate=useNavigate()
  const menu=useRef<HTMLDialogElement>(null)
  const [error,setError]=useState('')
  const [open,setOpen]=useState(false)
  useEffect(()=>{
    const desktop=window.matchMedia('(min-width: 68rem)')
    const close=()=>{if(desktop.matches)menu.current?.close()}
    desktop.addEventListener('change',close)
    return ()=>desktop.removeEventListener('change',close)
  },[])

  async function handleLogout(){
    menu.current?.close()
    try{
      await logout()
      navigate('/')
    }catch(err){setError(apiError(err))}
  }

  const navigation=<nav aria-label="Workspace">
    {NAV.map(({to,label,icon:Icon})=><NavLink key={to} to={to} onClick={()=>menu.current?.close()}>
      <Icon size={17}/>{label}
    </NavLink>)}
  </nav>
  const profile=<div className="profile">
    <Link to="/settings" aria-label="Profile and settings" onClick={()=>menu.current?.close()}>
      <span className="avatar">{user?.name.slice(0,1).toUpperCase()}</span>
      <span className="truncate">{user?.guest?'Guest':user?.name}</span>
    </Link>
    <Button variant="ghost" size="icon" onClick={handleLogout} title="Sign out" aria-label="Sign out"><LogOut size={17}/></Button>
  </div>

  return <div className="workspace">
    <a href="#workspace" className="sr-only focus:not-sr-only">Skip to content</a>
    <header className="workspace-head">
      <div>
        <Link className="workspace-brand" to="/dashboard">
          <Brand/>
          <span className="workspace-kicker">Personal workspace</span>
        </Link>
        {navigation}
        {profile}
        <Button className="drawer-trigger" variant="ghost" size="icon" aria-controls="mobile-menu" aria-expanded={open} aria-label="Toggle menu" onClick={()=>{menu.current?.showModal();setOpen(true)}}><Menu size={22}/></Button>
      </div>
    </header>
    <dialog ref={menu} id="mobile-menu" aria-label="Workspace navigation" onClose={()=>setOpen(false)}
      onClick={e=>{if(e.target===menu.current)menu.current.close()}}>
      <div>
        <div className="flex items-center justify-between"><Brand/>
          <Button size="icon" variant="ghost" aria-label="Close menu" onClick={()=>menu.current?.close()}><X size={20}/></Button>
        </div>
        {navigation}
        {profile}
      </div>
    </dialog>
    <main id="workspace" tabIndex={-1}>
      {error&&<div role="alert" className="mb-4 text-rose-700">{error}</div>}
      {children}
    </main>
  </div>
}
