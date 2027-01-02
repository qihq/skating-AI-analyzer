import {useBrief} from './practice-brief';
import {StudioLogin,useStudioLogout} from './studio-login';
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Link,NavLink,Navigate,Route,Routes,useLocation,useNavigate} from 'react-router-dom';
// Lucide 图标（ISC）；播放、课次和模型授权沿用家庭交付版。
import {CalendarDays, Settings2, Plus, UserRound, Monitor, ArrowUpRight, Video, CloudOff, RefreshCw, Sun, Moon, Download} from 'lucide-react';
import Sessions from '@family/components/TrialTrainingSessions';
import {useArchive,caption,type Archive} from './data';
import {Library,More} from './shelf';
import {Upload,Review} from './workspace';
import SettingsPage from '@family/pages/SettingsPage';
import {RecordRoutes,SavedComparison} from './record-routes';
import {AppearanceProvider} from '@family/components/AppearanceContext';
import {CapabilityProvider} from '@family/analysis-v2/CapabilityContext';
import {AppModeProvider} from '@family/components/AppModeContext';
import './records.css';
import '@family/media/media-player.css';
import './studio.css';
import './review.css';
import './transport.css';
import './family.css';
import {useAppMode} from '@family/components/AppModeContext';
import {SimpleRoutes,skater,views,type View,type Reminder} from './family-views';
import {Progress,Today} from './parent-home';
import {ArrowLeft,Check,ChevronDown,House,Film,Sprout,X} from 'lucide-react';

const tabs=[['/review','今日',House],['/library','片库',Film],['/sessions','课次',CalendarDays],['/progress-view','成长',Sprout],['/settings','设置',Settings2]] as const;
function Nav(){
  const {pathname}=useLocation();
  const selected=pathname.startsWith('/me')||pathname.startsWith('/parent/')||pathname.startsWith('/settings/')||['/debug','/golden'].includes(pathname)
    ? '/settings' : pathname.startsWith('/analysis/')||pathname==='/upload' ? '/library'
    : tabs.some(([path])=>path===pathname) ? pathname : '/progress-view';
  const index=tabs.findIndex(([path])=>path===selected);
  return <nav className="family-nav" aria-label="主导航">
    {tabs.map(([to,name,Icon])=><NavLink key={to} to={to} className={selected===to?'active':''} replace={pathname===to}><Icon size={21}/>{name}</NavLink>)}
    <i hidden={index<0} style={{transform:'translateX('+100*index+'%)'}}/>
  </nav>;
}
export function Loading({a}:{a:Archive}){return a.loading?<p className="state" role="status">正在读取家庭片库…</p>:a.error?<div className="state" role="alert"><CloudOff/>{a.error}<button onClick={a.refresh}><RefreshCw size={16}/>重新连接</button></div>:null;}
export function Heading({eyebrow,title,children}:{eyebrow:string,title:string,children?:React.ReactNode}){return <header className="page-heading"><div><div className="kicker"><i/>{eyebrow}</div><h1>{title}</h1></div>{children}</header>}
type InstallEvent = Event & {prompt:()=>Promise<void>;userChoice:Promise<unknown>};

function DeviceSettings({mode,setMode,install,setInstall}:{
  mode:string;setMode:(m:string)=>void;install:InstallEvent|null;setInstall:(v:null)=>void;
}){
  const logout=useStudioLogout();
  const [help,setHelp]=useState(false);
  const [installed,setInstalled]=useState(()=>matchMedia('(display-mode: standalone)').matches ||
    !!(navigator as Navigator & {standalone?:boolean}).standalone);
  useEffect(()=>{
    const done=()=>setInstalled(true);
    window.addEventListener('appinstalled',done);
    return ()=>window.removeEventListener('appinstalled',done);
  },[]);
  async function installApp(){
    if(!install){setHelp(!help);return}
    try{await install.prompt();await install.userChoice}
    catch{setHelp(true)}
    finally{setInstall(null)}
  }
  return <>
    <details>
      <summary>外观与主屏幕</summary>
      <div className="ice-options" role="group" aria-label="显示外观">
        {([['auto','自动',Monitor],['light','浅色',Sun],['dark','深色',Moon]] as const).map(([value,name,Icon])=>
          <button key={value} aria-pressed={value===mode} onClick={()=>setMode(value)}><Icon size={16}/>{name}</button>)}
      </div>
      <button disabled={installed} onClick={installApp}><Download size={18}/>{installed?'已安装':'添加到主屏幕'}</button>
      {help&&!installed&&<p>{/iPhone|iPad/.test(navigator.userAgent)?'在 Safari 的分享菜单里选择「添加到主屏幕」。':'打开家庭 HTTPS 地址，在浏览器菜单里选择「安装应用」或「添加到主屏幕」。'}</p>}
    </details>
    <details><summary>隐私与授权</summary><p>原片、课次和备注保存在家庭设备。发送给 AI 前，请在复盘页核对素材并确认。断网时不会自动发送。</p></details>
    {logout&&<button onClick={logout}>退出登录</button>}
  </>;
}
function App(){const a=useArchive(),current=useLocation(),navigate=useNavigate();
  const [savingAt,setSavingAt]=useState<typeof current>();
  const loc=savingAt??current;
  const onSaving=(busy:boolean)=>setSavingAt(busy?loc:undefined);
  const [mode,change]=useState(()=>localStorage.getItem('icebuddy.appearance')||'auto');const [install,setInstall]=useState<InstallEvent|null>(null);
  const {switchToChildMode}=useAppMode();
  const [view,setView]=useState<View>(()=>{
    const v=localStorage.getItem('icebuddy.studio.view');return v==='child'||v==='elder'?v:'parent';
  });
  const [reminder,setReminder]=useState<Reminder>(),[online,setOnline]=useState(navigator.onLine);
  const parent=view==='parent', home=loc.pathname==='/review', review=loc.pathname.startsWith('/analysis/');
  const shared=useBrief(a.who,a.people.some(p=>p.id===a.who)&&!parent&&(home||loc.pathname==='/practice'));
  const popup=React.useRef<HTMLDialogElement>(null);
  const menu=!!loc.state?.viewMenu && !savingAt;
  const modeButton=React.useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const dialog=popup.current!;
    if(menu)dialog.showModal();
    else if(dialog.open){dialog.close();modeButton.current?.focus({preventScroll:true})}
  },[menu]);
  useEffect(()=>{
    const network=()=>setOnline(navigator.onLine);
    window.addEventListener('online',network);window.addEventListener('offline',network);
    return()=>{window.removeEventListener('online',network);window.removeEventListener('offline',network)};
  },[]);
  const refreshOnResume=(home||(!parent&&loc.pathname==='/album'))&&!loc.state?.preview&&!menu&&!savingAt;
  useEffect(()=>{
    if(!refreshOnResume)return;
    const resume=()=>{if(!document.hidden && navigator.onLine)a.resume()};
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)resume()};
    window.addEventListener('pageshow',restore);
    return()=>{document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);window.removeEventListener('pageshow',restore)};
  },[refreshOnResume,a.resume]);
  useEffect(()=>{
    if(!reminder)return;
    const check=()=>{if(reminder.day!==new Date().toDateString()||reminder.who!==a.who)setReminder(undefined)};
    check();document.addEventListener('visibilitychange',check);
    const midnight=new Date();midnight.setHours(24,0,0,0);
    const id=setTimeout(check,midnight.getTime()-Date.now()+50);
    return()=>{clearTimeout(id);document.removeEventListener('visibilitychange',check)};
  },[reminder,a.who]);
  useEffect(()=>{if(shared.version)setReminder(undefined)},[shared.version]);
  function changeWho(id:string){switchToChildMode();setReminder(undefined);a.setWho(id)}
  function selectView(next:View){
    if(next===view){navigate(-1);return}
    switchToChildMode();if(next==='parent')setReminder(undefined);
    localStorage.setItem('icebuddy.studio.view',next);setView(next);
    navigate('/review',{replace:true});
  }
  useEffect(()=>{
    document.documentElement.dataset.mode=mode;
    localStorage.setItem('icebuddy.appearance',mode);
    const scheme=matchMedia('(prefers-color-scheme: dark)');
    function applyTheme(){
      const dark=mode==='dark'||(mode==='auto'&&scheme.matches);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#101820':'#ffffff');
    }
    applyTheme();
    scheme.addEventListener('change',applyTheme);
    return ()=>scheme.removeEventListener('change',applyTheme);
  },[mode]);
  useEffect(()=>{const cb=(event:Event)=>{event.preventDefault();setInstall(event as InstallEvent)};window.addEventListener('beforeinstallprompt',cb);return()=>window.removeEventListener('beforeinstallprompt',cb)},[]);
  const positions=React.useRef(new Map<string,number>());
  React.useLayoutEffect(()=>{
    const key=loc.key;
    const saved=positions.current;
    if(loc.state?.pinDialog || loc.state?.viewMenu)return;
    if(saved.has(key) || !loc.state?.library)window.scrollTo(0,saved.get(key)??0);
    return ()=>{
      saved.set(key,window.scrollY);
      if(saved.size>80)saved.delete(saved.keys().next().value!);
    };
  },[loc.key]);
  const subpage=parent?!!new URLSearchParams(loc.search).get("section")||!tabs.some(([path])=>path===loc.pathname):!home||!!loc.state?.preview;
  const back=()=>{
    if(window.history.state?.idx>0){navigate(-1);return}
    const settings=loc.pathname.startsWith('/settings/')||loc.pathname==='/parent/setup'||loc.search.includes('section=');
    navigate(settings?'/settings':'/review',{replace:true});
  };
  return <div className={'family '+view+(review?' reviewing':'')}>
    <a className="skip" href="#content">跳到内容</a>
    <header className="family-bar" {...(savingAt?{inert:''}:{})}>
      {subpage?<button className="bare" onClick={back}><ArrowLeft size={21}/>返回</button>:
        <Link className="wordmark" to="/review"><img src="/brand.svg" alt=""/>IceBuddy</Link>}
      {parent&&<Nav/>}
      <button ref={modeButton} className="bare mode-selector" aria-haspopup="dialog" aria-label={'切换展示模式，当前'+views[view]} onClick={()=>navigate(loc.pathname+loc.search,{state:{...loc.state,viewMenu:true}})}>
        <UserRound size={19}/><span>{parent?skater(a):views[view]}</span><ChevronDown size={16}/>
      </button>
    </header>
    {!online&&<p className="connection" role="status">网络已断开。保留当前页面，恢复连接后再试。</p>}
    <main id="content" key={view+loc.pathname}>
      {!parent?<SimpleRoutes at={loc} onSaving={onSaving} a={a} child={view==='child'} online={online} text={shared.text??(shared.unsupported&&reminder?.who===a.who?reminder.text:undefined)} failed={shared.failed}/>:<Routes location={loc}>
        <Route path="/" element={<Navigate replace to="/review"/>}/>
        <Route path="/review" element={<Today key={a.who} a={a}/>}/><Route path="/library" element={<Library a={a}/>}/>
        <Route path="/upload" element={<Upload a={{...a,setWho:changeWho}} onSaving={onSaving} online={online}/>}/>
        <Route path="/analysis/:id" element={<Review a={a} onConfirm={(who,text)=>setReminder(text?{who,text,day:new Date().toDateString()}:undefined)}/>}/>
        <Route path="/sessions" element={<><Heading title="训练课次" eyebrow="TRAINING JOURNAL"/><div className="legacy sessions"><Sessions title="" description="" selectedSkater={{id:a.who,change:changeWho}} onSessionsChanged={a.refresh} sessionVideos={id=>a.rows.filter(r=>r.session_id===id).map(r=><p key={r.id}><Link to={'/analysis/'+r.id}><Video size={16}/>{caption(r,a.sessions)}<ArrowUpRight size={15}/></Link></p>)}/><More a={a}/></div></>}/>
        <Route path="/progress-view" element={<Progress key={a.who} a={a}/>}/>
        <Route path="/settings" element={<SettingsPage onProfileSaved={a.refresh} device={<DeviceSettings mode={mode} setMode={change} install={install} setInstall={setInstall}/>}/>}/>
        <Route path="/compare/results/:comparison_id" element={<SavedComparison who={a.who}/>}/>
        <Route path="/compare/:id_a/:id_b" element={<Progress key={a.who} a={a}/>}/>
        <Route path="*" element={<RecordRoutes/>}/>
      </Routes>}
    </main>
    <dialog ref={popup} className="view-sheet" aria-label="展示模式" onCancel={e=>{e.preventDefault();navigate(-1)}} onClick={e=>{if(e.target===e.currentTarget)navigate(-1)}}>
      <div><div className="line-pair"><h2>这台设备怎么用</h2><button className="bare" aria-label="关闭" onClick={()=>navigate(-1)}><X/></button></div>
        {(Object.keys(views) as View[]).map(v=><button key={v} aria-pressed={view===v} onClick={()=>selectView(v)}>{views[v]}{view===v&&<Check/>}</button>)}
        {view!=='child'&&<label>当前练习档案<select value={a.who} onChange={e=>{changeWho(e.target.value);navigate('/review',{replace:true})}}>
          {!a.people.some(p=>p.id===a.who)&&<option value="">选择孩子</option>}
          {a.people.map(p=><option key={p.id} value={p.id}>{p.display_name||p.name}</option>)}
        </select></label>}

      </div>
    </dialog>
  </div>;
}
export function Add(){return <Link className="primary" to="/upload"><Plus size={18}/>添加视频</Link>}
// 老主屏图标从 /home 启动。普通浏览器和站内成长链接仍使用原路由。
if(location.pathname==='/home'&&!location.search&&!location.hash&&
  (matchMedia('(display-mode: standalone)').matches||(navigator as Navigator & {standalone?:boolean}).standalone)){
  history.replaceState(history.state,'','/review');
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><AppearanceProvider><StudioLogin><CapabilityProvider><AppModeProvider sessionOnly><App/></AppModeProvider></CapabilityProvider></StudioLogin></AppearanceProvider></BrowserRouter>);
if('serviceWorker' in navigator && window.isSecureContext)window.addEventListener('load',()=>{
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(registration=>{
    // 新版接管下次导航，保留眼前的上传、选片和播放。
    const update=()=>{if(!document.hidden&&navigator.onLine)void registration.update().catch(()=>{})};
    document.addEventListener('visibilitychange',update);
    window.addEventListener('online',update);
  }).catch(()=>{});
});
