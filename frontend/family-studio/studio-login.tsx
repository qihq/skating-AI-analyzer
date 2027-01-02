import {createContext,useContext,useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {apiClient} from '@family/api/client';

type Session={required:boolean;authenticated:boolean};
const url='/icebuddy/session';
const Logout=createContext<(()=>void)|undefined>(undefined);
export const useStudioLogout=()=>useContext(Logout);

export function StudioLogin({children}:{children:ReactNode}){
  const [session,setSession]=useState<Session>();
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[visible,setVisible]=useState(false);
  async function refresh(){
    try{setSession((await apiClient.get<Session>(url)).data);setError('')}
    catch{setSession(undefined);setError('暂时连不到登录入口。')}
  }
  useEffect(()=>{
    void refresh();
    const resume=(e:PageTransitionEvent)=>{if(e.persisted)void refresh()};
    window.addEventListener('pageshow',resume);
    return()=>window.removeEventListener('pageshow',resume);
  },[]);
  useEffect(()=>{
    if(!session?.required||!session.authenticated)return;
    const id=apiClient.interceptors.response.use(r=>r,e=>{
      if(e.response?.status===401 && !e.config?.url?.includes(url))void refresh();
      return Promise.reject(e);
    });
    return()=>apiClient.interceptors.response.eject(id);
  },[session]);
  async function login(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError('');
    const form=new FormData(e.currentTarget);
    try{
      const {data}=await apiClient.post<Session>(url,{username:form.get('username'),password:form.get('password')});
      setSession(data);
    }catch(e){
      setError((e as {response?:{data?:{detail?:string}}}).response?.data?.detail||'暂时无法登录，请再试一次。')
    }finally{setBusy(false)}
  }
  if(session && (!session.required||session.authenticated))return <Logout.Provider value={session.required?()=>{
    void apiClient.delete<Session>(url).then(({data})=>setSession(data),()=>void refresh());
  }:undefined}>{children}</Logout.Provider>;
  return <main className="family studio-login"><section>
    <img src="/brand.svg" alt="" width="52" height="52"/>
    <h1>冰上训练室</h1>
    {session?.required?<form onSubmit={login}>
      <p>登录后回到刚才的页面。</p>
      <label>用户名<input name="username" autoComplete="username" autoFocus required/></label>
      <label>密码<input name="password" autoComplete="current-password" type={visible?'text':'password'} required/></label>
      <button type="button" className="secondary" aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?'隐藏密码':'显示密码'}</button>
      {error&&<p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy?'正在登录…':'登录'}</button>
    </form>:error?<><p role="alert">{error}</p><button onClick={()=>void refresh()}>重新连接</button></>:<p role="status">正在确认登录状态…</p>}
  </section></main>;
}
