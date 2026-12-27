import {createContext,useContext,useEffect,useState,type ReactNode} from 'react'
import {api} from '../lib/api'
import type {AppConfig,User} from '../lib/types'

type AuthState={
  user:User|null
  config:AppConfig|null
  loading:boolean
  login:(email:string,password:string)=>Promise<User>
  register:(name:string,email:string,password:string)=>Promise<User>
  startGuest:(demo?:boolean)=>Promise<User>
  logout:()=>Promise<void>
  deleteAccount:()=>Promise<void>
  refresh:()=>Promise<void>
}

const AuthContext=createContext<AuthState|null>(null)

export function AuthProvider({children}:{children:ReactNode}){
  const [user,setUser]=useState<User|null>(null)
  const [config,setConfig]=useState<AppConfig|null>(null)
  const [loading,setLoading]=useState(true)

  const refresh=async()=>{
    try{
      const [cfg,u]=await Promise.allSettled([api.config(),api.me()])
      if(cfg.status==='fulfilled')setConfig(cfg.value)
      if(u.status==='fulfilled')setUser(u.value)
      else setUser(null)
    }finally{
      setLoading(false)
    }
  }

  useEffect(()=>{void refresh()},[])

  const login=async(email:string,password:string)=>{
    const u=await api.login({email,password})
    setUser(u)
    return u
  }

  const register=async(name:string,email:string,password:string)=>{
    const u=await api.register({name,email,password})
    setUser(u)
    return u
  }

  const startGuest=async(demo=true)=>{
    const u=await api.guest(demo)
    setUser(u)
    return u
  }

  const logout=async()=>{
    await api.logout()
    setUser(null)
  }

  const deleteAccount=async()=>{
    await api.deleteAccount()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{user,config,loading,login,register,startGuest,logout,deleteAccount,refresh}}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(){
  const ctx=useContext(AuthContext)
  if(!ctx)throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
