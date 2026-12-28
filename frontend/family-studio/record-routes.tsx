import {lazy, Suspense, type ReactNode} from 'react';
import {Link, Navigate, Route, Routes, useParams} from 'react-router-dom';
import {useAppMode} from '@family/components/AppModeContext';
import LocalAnalysisRoute from '@family/components/LocalAnalysisRoute';

const Growth = lazy(()=>import('@family/pages/GrowthHomePage'));
const Chapters = lazy(()=>import('@family/pages/MonthlyChaptersPage'));
const Annual = lazy(()=>import('@family/pages/AnnualCollectionPage'));
const Skills = lazy(()=>import('@family/pages/SkillTreePage'));
const Snowball = lazy(()=>import('@family/pages/SnowballPage'));
const Archive = lazy(()=>import('@family/pages/ArchivePage'));
const History = lazy(()=>import('@family/pages/HistoryPage'));
const Compare = lazy(()=>import('@family/pages/ComparePage'));
const Chat = lazy(()=>import('@family/pages/AnalysisChatPage'));
const Plan = lazy(()=>import('@family/pages/PlanPage'));
const Report = lazy(()=>import('@family/analysis-v2/components/AnalysisExperienceReport'));
const Workspace = lazy(()=>import('@family/pages/ReportWorkspacePage'));
const Pose = lazy(()=>import('@family/pages/PoseDebugPage'));
const Target = lazy(()=>import('@family/pages/TargetSelectionPage'));
const Family = lazy(()=>import('@family/pages/SettingsPage'));
const ParentSetup = lazy(()=>import('@family/pages/ParentSetupPage'));
const Advanced = lazy(()=>import('@family/modern/ModernMeSpace').then(m=>({default:m.ModernAdvancedTool})));

function Parent({children}:{children:ReactNode}) {
  const {isParentMode,enterParentMode}=useAppMode();
  return isParentMode ? children : <div className="state"><button type="button" onClick={()=>void enterParentMode()}>进入家长模式</button></div>;
}

export function RecordLinks({group}:{group:'growth'|'family'}) {
  const links=group==='growth' ? [
    ['/home','成长首页'],['/history','历史复盘'],['/archive','成长时间线'],['/path','技能树'],
    ['/chapters','月度篇章'],['/annual','年度记录'],['/snowball','回忆雪球'],['/analysis-chat','分析对话'],
  ] : [['/me','家庭与档案'],['/me/advanced','高级工具']];
  return <nav className="record-links" aria-label={group==='growth'?'成长与练习':'家庭设置'}>
    {links.map(([to,name])=><Link className="secondary" key={to} to={to}>{name}</Link>)}
  </nav>;
}

export function SavedComparison({who}:{who:string}){
  const {comparison_id}=useParams();
  if(!who)return <p role="status">正在核对档案…</p>;
  return <div className="record-view"><Suspense fallback={<p role="status">正在读取对比…</p>}><Compare key={JSON.stringify([who,comparison_id])} expectedSkater={who}/></Suspense></div>;
}
export function RecordRoutes() {
  return <div className="record-view"><Suspense fallback={<p className="state" role="status">正在打开记录…</p>}><Routes>
    <Route path="/home" element={<><RecordLinks group="growth"/><Growth/></>}/>
    <Route path="/growth" element={<><RecordLinks group="growth"/><Growth/></>}/>
    <Route path="/chapters" element={<Chapters/>}/>
    <Route path="/annual" element={<Annual/>}/>
    <Route path="/path" element={<Skills/>}/>
    <Route path="/skills" element={<Navigate to="/path" replace/>}/>
    <Route path="/snowball" element={<Snowball/>}/>
    <Route path="/archive" element={<Archive/>}/>
    <Route path="/progress" element={<Navigate to="/archive" replace/>}/>
    <Route path="/history" element={<History/>}/>
    <Route path="/analysis-chat" element={<Chat autoSelectFirst={false} showSelectorWhenEmpty/>}/>
    <Route path="/plan/:plan_id" element={<Plan/>}/>
    <Route path="/report/:id" element={<LocalAnalysisRoute><Report/></LocalAnalysisRoute>}/>
    <Route path="/report/:id/workspace" element={<Workspace/>}/>
    <Route path="/report/:id/pose-debug" element={<Pose/>}/>
    <Route path="/report/:id/target" element={<Target/>}/>
    <Route path="/me" element={<Family/>}/>
    <Route path="/parent/setup" element={<ParentSetup/>}/>
    <Route path="/me/advanced" element={<Parent><Advanced/></Parent>}/>
    <Route path="/settings/api" element={<Parent><Advanced/></Parent>}/>
    <Route path="/debug" element={<Parent><Advanced initialTool="debug"/></Parent>}/>
    <Route path="/golden" element={<Parent><Advanced initialTool="golden"/></Parent>}/>
    <Route path="*" element={<p className="state">找不到该页面。<Link to="/review">返回工作台</Link></p>}/>
  </Routes></Suspense></div>;
}
