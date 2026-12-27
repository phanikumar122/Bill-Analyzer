import {lazy,Suspense,type ReactNode} from 'react'
import {BrowserRouter,Navigate,Route,Routes} from 'react-router'
import {Loader2} from 'lucide-react'
import {AuthProvider,useAuth} from './context/AuthContext'
import {Layout} from './components/Layout'
import {Landing} from './pages/Landing'

const Dashboard=lazy(()=>import('./pages/Dashboard').then(m=>({default:m.Dashboard})))

const BillDetail=lazy(()=>import('./pages/BillDetail').then(m=>({default:m.BillDetail})))

const Settings=lazy(()=>import('./pages/Settings').then(m=>({default:m.Settings})))

const Assistant=lazy(()=>import('./pages/Assistant').then(m=>({default:m.Assistant})))

const Upload=lazy(()=>import('./pages/Upload').then(m=>({default:m.Upload})))

const Bills=lazy(()=>import('./pages/Bills').then(m=>({default:m.Bills})))

function FullScreenLoader(){
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-500">
      <Loader2 className="mr-2 h-5 w-5 animate-spin"/>
      Loading Smart Bill Analyzer…
    </div>
  )
}

function Protected({children}:{children:ReactNode}){
  const {user,loading}=useAuth()
  if(loading)return <FullScreenLoader/>
  if(!user)return <Navigate to="/" replace/>
  return <Layout><Suspense fallback={<p role="status">Loading…</p>}>{children}</Suspense></Layout>
}

function PublicEntry(){
  const {user,loading}=useAuth()
  if(loading)return <FullScreenLoader/>
  if(user)return <Navigate to="/dashboard" replace/>
  return <Landing/>
}

export function App(){
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<PublicEntry/>}/>
          <Route path="/dashboard" element={<Protected><Dashboard/></Protected>}/>
          <Route path="/upload" element={<Protected><Upload/></Protected>}/>
          <Route path="/bills" element={<Protected><Bills/></Protected>}/>
          <Route path="/bills/:id" element={<Protected><BillDetail/></Protected>}/>
          <Route path="/assistant" element={<Protected><Assistant/></Protected>}/>
          <Route path="/settings" element={<Protected><Settings/></Protected>}/>
          <Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
