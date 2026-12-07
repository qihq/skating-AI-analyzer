import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Link,NavLink,Navigate,Route,Routes,useLocation,useNavigate} from 'react-router-dom';
// Lucide 图标（ISC）；播放、课次和模型授权沿用家庭交付版。
import {LayoutDashboard,LibraryBig,CalendarDays,Settings2,Plus,ChevronRight,UserRound,Radio,Monitor,PanelLeft,ArrowUpRight,Video,NotebookPen,CloudOff,RefreshCw,Sun,Moon,Download,MonitorSmartphone} from 'lucide-react';
import Sessions from '@family/components/TrialTrainingSessions';
import {useArchive,date,caption,type Archive} from './data';
import {Desk,Library} from './shelf';
import {Upload,Review} from './workspace';
import {RecordLinks,RecordRoutes} from './record-routes';
import {AppearanceProvider} from '@family/components/AppearanceContext';
import {CapabilityProvider} from '@family/analysis-v2/CapabilityContext';
import {AppModeProvider} from '@family/components/AppModeContext';
import './records.css';
import '@family/media/media-player.css';
import './studio.css';
import './transport.css';

const tabs=[['/review','工作台',LayoutDashboard],['/library','视频片库',LibraryBig],['/sessions','训练课次',CalendarDays],['/settings','设置',Settings2]] as const;
function Nav({mobile=false}:{mobile?:boolean}){return <nav aria-label={mobile?'手机导航':'主导航'} className={mobile?'bottom-nav':'main-nav'}>{tabs.map(([to,name,Icon])=><NavLink key={to} to={to}><Icon size={19}/><span>{name}</span></NavLink>)}</nav>}
export function Loading({a}:{a:Archive}){return a.loading?<p className="state" role="status">正在读取家庭片库…</p>:a.error?<div className="state" role="alert"><CloudOff/>{a.error}<button onClick={a.refresh}><RefreshCw size={16}/>重新连接</button></div>:null;}
export function Heading({eyebrow,title,children}:{eyebrow:string,title:string,children?:React.ReactNode}){return <header className="page-heading"><div><div className="kicker"><i/>{eyebrow}</div><h1>{title}</h1></div>{children}</header>}
function Settings({mode,setMode,install,setInstall}:{mode:string,setMode:(m:string)=>void,install:any,setInstall:(v:any)=>void}){const [instruction,setInstruction]=useState(false);const installed=matchMedia('(display-mode: standalone)').matches||!!(navigator as any).standalone;return <><Heading eyebrow="PREFERENCES" title="训练室设置"/><section className="settings-block"><h2><Monitor size={19}/>显示外观</h2><div className="seg">{([['auto','跟随系统',Monitor],['light','浅色',Sun],['dark','深色',Moon]] as const).map(([v,n,I])=><button aria-pressed={v===mode} key={v} onClick={()=>setMode(v)}><I size={16}/>{n}</button>)}</div></section><section className="settings-block"><h2><MonitorSmartphone size={20}/>主屏幕应用</h2><button className="secondary" disabled={installed} onClick={async()=>{if(!install){setInstruction(v=>!v);return;}await install.prompt();await install.userChoice;setInstall(null);}}><Download size={17}/>{installed?'已从主屏幕打开':'添加到主屏幕'}</button>{instruction&&<p>{/iPhone|iPad/.test(navigator.userAgent)?'在 Safari 的分享菜单中选择「添加到主屏幕」。':'使用支持安装的浏览器，在菜单中选择「安装应用」或「添加到主屏幕」。手机端请打开家庭 HTTPS 地址。'}</p>}</section><section className="settings-block"><h2><NotebookPen size={19}/>保存与授权</h2><p>原片、课次和备注保存在家庭设备。发送给 AI 前，请在复盘页核对素材并确认。断网不会自动发送。</p></section><section className="settings-block"><h2><UserRound size={19}/>家庭设置</h2><RecordLinks group="family"/></section></>}
function App(){const a=useArchive(),loc=useLocation(),navigate=useNavigate();const [mode,change]=useState(()=>localStorage.getItem('icebuddy.appearance')||'auto');const [install,setInstall]=useState<any>(null);
  useEffect(()=>{document.documentElement.dataset.mode=mode;localStorage.setItem('icebuddy.appearance',mode)},[mode]);
  useEffect(()=>{const cb=(event:Event)=>{event.preventDefault();setInstall(event)};window.addEventListener('beforeinstallprompt',cb);return()=>window.removeEventListener('beforeinstallprompt',cb)},[]);
  useEffect(()=>{window.scrollTo(0,0)},[loc.pathname]);
  const name=tabs.find(([p])=>p===loc.pathname)?.[1]||(loc.pathname==='/upload'?'添加视频':'视频复盘');
  return <div className="shell"><a className="skip" href="#content">跳到内容</a><aside className="rail"><Link className="brand" to="/review"><img src="/brand.svg" alt=""/><b>IceBuddy<small>冰上训练室</small></b></Link><div className="rail-label">工作空间</div><Nav/><div className="rail-foot"><Radio size={17}/><span>{a.loading?'连接中':a.error?'设备未连接':'家庭设备已连接'}</span></div></aside><div className="body"><header className="topbar"><Link className="mini-brand" to="/review"><img src="/brand.svg" alt=""/><b>IceBuddy</b></Link><div className="crumb"><PanelLeft size={16}/>冰上训练室<ChevronRight size={14}/><strong>{name}</strong></div><div className="profile"><span className="top-date">{date(new Date().toISOString())}</span><UserRound size={17}/><select aria-label="当前练习档案" value={a.who} onChange={e=>{a.setWho(e.target.value);if(loc.pathname.startsWith("/analysis/"))navigate("/library")}}>{!a.people.length&&<option value="">家庭档案</option>}{a.people.map(p=><option key={p.id} value={p.id}>{p.display_name||p.name}</option>)}</select></div></header><main id="content"><Routes><Route path="/" element={<Navigate replace to="/review"/>}/><Route path="/review" element={<><Desk a={a}/><RecordLinks group="growth"/></>}/><Route path="/library" element={<Library a={a}/>}/><Route path="/upload" element={<Upload a={a}/>}/><Route path="/analysis/:id" element={<Review a={a}/>}/><Route path="/sessions" element={<><Heading title="训练课次" eyebrow="TRAINING JOURNAL"/><div className="legacy sessions"><Sessions title="课次日历" description="" selectedSkater={{id:a.who,change:a.setWho}} onSessionsChanged={a.refresh} sessionVideos={id=>a.rows.filter(r=>r.session_id===id).map(r=><p key={r.id}><Link to={'/analysis/'+r.id}><Video size={16}/>{caption(r,a.sessions)}<ArrowUpRight size={15}/></Link></p>)}/></div></>}/><Route path="/settings" element={<Settings mode={mode} setMode={change} install={install} setInstall={setInstall}/>}/><Route path="*" element={<RecordRoutes/>}/></Routes></main></div><Nav mobile/></div>;
}
export function Add(){return <Link className="primary" to="/upload"><Plus size={18}/>添加视频</Link>}
createRoot(document.getElementById('root')!).render(<BrowserRouter><AppearanceProvider><CapabilityProvider><AppModeProvider><App/></AppModeProvider></CapabilityProvider></AppearanceProvider></BrowserRouter>);
if('serviceWorker' in navigator && window.isSecureContext)window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(()=>{});});
