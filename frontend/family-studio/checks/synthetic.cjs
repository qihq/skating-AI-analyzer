// 仅供本地 Playwright 和家庭演示。示例评价为手写内容，站点没有代理或真实存储。
const http=require('node:http');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {once}=require('node:events');
const studio=path.resolve(__dirname,'..');
const art=path.resolve(studio,'../../docs/ui-redesign/art');

// 手动演示不打开相册。仅自动检查在隔离的浏览器上下文里经过原生选片入口。
const notice=`<aside style="text-align:center;background:#e6f2ff;color:#122338;padding:8px;font:15px system-ui">合成演示 · 关闭服务后清空 · 演示 PIN 1234</aside>
<script>
  document.addEventListener('drop',e=>{e.stopImmediatePropagation();e.preventDefault()},true);
  document.addEventListener('click',async e=>{
    if(!e.target.matches('input[type=file]'))return;
    e.preventDefault();
    const sample=await (await fetch('/api/analysis/A/video')).blob();
    const transfer=new DataTransfer();
    transfer.items.add(new File([sample],'sample.mp4',{type:'video/mp4'}));
    e.target.files=transfer.files;
    e.target.dispatchEvent(new Event('change',{bubbles:true}));
  },true);
</script>`;

function readBody(req,res,handle){
  let body='';
  req.setEncoding('utf8');
  req.on('data',chunk=>{if(body.length<8192)body+=chunk});
  req.on('end',()=>{
    try{
      const data=JSON.parse(body);
      if(!data || typeof data!=='object' || body.length>8192)throw Error();
      handle(data);
    }catch{res.writeHead(400);res.end()}
  });
}

async function start(demo=false,cooperate=demo,clock=()=>new Date()){
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'icebuddy-check-'));
  const site=process.env.STUDIO_SITE || path.join(work,'site');
  if(!process.env.STUDIO_SITE){
    execFileSync(process.execPath,['../node_modules/vite/bin/vite.js','build','--outDir',site],
      {cwd:studio,stdio:'inherit',windowsHide:true});
  }
  const sample=path.join(work,'sample.mp4');
  execFileSync(process.env.FFMPEG||'ffmpeg',['-v','error','-framerate','1','-i',path.join(art,'ice-%d.webp'),
    '-vf','scale=960:540,fps=24','-t','5','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',sample],{windowsHide:true});
  const film=fs.readFileSync(sample);
  const probe=JSON.parse(execFileSync(process.env.FFPROBE||'ffprobe',['-v','error','-show_entries','frame=pts,pts_time,duration_time:stream=time_base','-of','json',sample],{encoding:'utf8'}));
  const timeline={timestamp_status:'exact',frames:probe.frames.map((f,i)=>({source_frame_index:i,pts_sec:Number(f.pts_time),duration_sec:Number(f.duration_time),status:'exact'}))};
  const rows=['A','B','C'].map((id,i)=>({id,skater_id:'ice',skater_name:'小冰',action_type:'跳跃',session_id:'s'+id,action_subtype:i<2?'华尔兹跳':'未指定',media_status:'ready',status:'media_only',created_at:'2026-12-'+(27-7*i)+'T10:00:00',note:['落冰后的滑出','前外刃滑行','转身练习'][i]}));
  const frames=[0,1,2,3,4].map(i=>({seek_time:i,playback_time:i,width:960,height:540,candidates:[],source_pts:probe.frames[i*24].pts,source_time_base:probe.streams[0].time_base}));
  const track=frames.map(()=>({status:'not_run',reason:'',box:null,source:null,segment:null,pose:null}));
  const clip={key:'take',window:[0,5],anchor:1,frames,annotations:{},review_range:[0,2],active_revision:'one',jump_story_manual:{one:{landing:1}},review_rows:{},revisions:{one:{rows:track,choice:{index:1,candidate:null},association_version:'demo'}},jump_attempts:[{start:0,end:2,peak:1},{start:2,end:4,peak:3}]};
  const states=new Map(rows.map(({id})=>[id,{active:'take',clips:{take:structuredClone(clip)},discovery_complete:true}]));
  const frame={label:'F2',time:1,frame:1};
  const practice={receipt:'demo',clip:'take',revision:'one',kind:'ai',index:0,range:[0,2],lesson_version:3,sources:['视频','静帧'],frames:[frame],strength:'滑出时，双臂一直舒展开。',action:'落冰滑出',priority:'落冰后，先稳住再收手。',observed:'收手时身体跟着转了。',drill:'滑出时张开双臂，稳住再收手。',text:'滑出时张开双臂，稳住再收手。',check:'看收手时身体会不会跟着转。',limitation:'这个角度看不清冰刀用刃。',claim_frames:{priority:[frame],strength:[{label:'F1',frame:0,time:0}]}};
  const history=[{fingerprint:'demo',times:[0,2],mode:'lesson',clip:'take',revision:'one',range:[0,2],current:true,status:'saved',practice}];
  const sessions=rows.map(r=>({id:r.session_id,skater_id:r.skater_id,session_date:r.created_at.slice(0,10),location:r.note}));
  const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(clock());
  let saved=null,brief=null,version=0;
  function invalidate(){brief=null;version++}
  const current=()=>states.get('A').clips.take.review_range.join(':')===practice.range.join(':')&&!practice.historical;
  function reminder(req,res,send,who){
    if(brief&&(!current()||brief.day!==today()))invalidate();
    const etag=()=> '"'+who+'-'+version+'"';
    const reply=()=>{res.setHeader('ETag',etag());send(who==='ice'?brief:null)};
    if(req.method==='GET')return reply();
    if(req.headers['x-parent-pin']!=='1234')return send({},403);
    if(who!=='ice')return send({},409);
    if(req.headers['if-match']!==etag())return send({},412);
    if(req.method==='DELETE'){invalidate();return reply()}
    if(req.method!=='PUT')return send({},405);
    readBody(req,res,v=>{
      if(req.headers['if-match']!==etag())return send({},412);
      if(!saved||!current()||v.day!==today()||v.course!=='A'||
        !['receipt','kind','index','clip','revision','range'].every(k=>JSON.stringify(v[k])===JSON.stringify(saved[k])))return send({},409);
      if(typeof v.text!=='string'||!v.text.trim()||v.text.length>80||/[\r\n]/.test(v.text))return send({},400);
      brief={skater_id:who,day:today(),text:v.text.trim()};version++;reply();
    });
  }
  const comparisons=cooperate?[{id:'saved-pair',skater_id:'ice',analysis_a_id:'B',analysis_b_id:'A',status:'completed'}]:[];
  const server=http.createServer((req,res)=>{
   const {pathname:p,searchParams:q}=new URL(req.url,'http://localhost');
   res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'");
   const send=(x,n=200)=>{res.writeHead(n,{'Content-Type':'application/json'});res.end(JSON.stringify(x))};
   if(!p.startsWith('/api/')){
     const target=path.join(site,/^\/(assets\/[a-zA-Z0-9._-]+|brand.svg|icon-\d+.png|(studio|site)\.webmanifest|sw.js|offline.html)$/.test(p)?p:'index.html');
     if(!fs.existsSync(target))return send({},404);
     if(demo && target===path.join(site,'index.html')){
       res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
       return res.end(fs.readFileSync(target,'utf8').replace('<body>', '<body>'+notice));
     }
     const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'}[path.extname(target)];
     res.writeHead(200,{'Content-Type':type||'application/octet-stream','Cache-Control':'no-cache'});return fs.createReadStream(target).pipe(res);
   }
   res.setHeader('Cache-Control','no-store');
   const target=p.match(/^\/api\/skaters\/(ice|other)\/practice-today$/);
   if(target)return cooperate?reminder(req,res,send,target[1]):send({},404);
   if(p==='/api/analysis/comparisons'){
     if(req.method==='GET')return send(comparisons);
     if(req.method!=='POST'||!cooperate)return send({},405);
     return readBody(req,res,({id_a,id_b})=>{
       if(id_a===id_b||![id_a,id_b].every(id=>rows.some(r=>r.id===id)))return send({},400);
       const pair={id:'pair-'+comparisons.length,skater_id:'ice',analysis_a_id:id_a,analysis_b_id:id_b,status:'pending'};
       comparisons.unshift(pair);send(pair);
     });
   }
   const pair=comparisons.find(r=>p==='/api/analysis/comparisons/'+r.id);
   if(pair)return send({...pair,result:pair.status!=='completed'?null:{
     analysis_a:rows.find(r=>r.id===pair.analysis_a_id),analysis_b:rows.find(r=>r.id===pair.analysis_b_id),
     video_compare:null,quality:null,score_delta:null,keyframe_compare:[],metric_deltas:[],subscore_deltas:[],
     summary:{improved:[],added:[],unchanged:[]},ai_narrative:null,video_ai_report:null,
   }});
   if(p==='/api/capabilities')return send({});
   if(p.endsWith('/review-pose'))return send([]);
   if(p==='/api/skaters/')return send([{id:'ice',name:'小冰'},{id:'other',name:'小雪'}]);
   if(p.endsWith('/sessions'))return send(p.includes('/ice/')?sessions:[]);
   if(p==='/api/trial')return send({profile:'selfuse-review',video_upload:true});
   if(p.endsWith('/has-pin'))return send({has_pin:true,pin_length:4});
   if(p.endsWith('/verify-pin'))return readBody(req,res,({pin})=>send({valid:pin==='1234'}));
   if(p==='/api/analysis/')return send(q.get('skater_id')==='ice'?rows.slice(+q.get('offset'),+q.get('offset')+Number(q.get('limit')||24)):[]);
   if(p.endsWith('/video')){
     const start=Number(req.headers.range?.match(/bytes=(\d+)/)?.[1]||0);
     res.writeHead(206,{'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Range':'bytes '+start+'-'+(film.length-1)+'/'+film.length,'Content-Length':film.length-start});return res.end(film.subarray(start));
   }
   if(cooperate&&p.endsWith('/upload')){
     const chunks=[];let length=0;
     req.on('data',chunk=>{length+=chunk.length;if(length<=film.length+4096)chunks.push(chunk)});
     return req.on('end',()=>{
       const body=Buffer.concat(chunks);
       if(length>film.length+4096||!body.includes(film)||!body.includes('name="skater_id"\r\n\r\nice\r\n'))return send({},400);
       const id='sample-'+rows.length;
       rows.unshift({...rows[0],id,session_id:null,note:'新保存的合成视频',action_subtype:'未指定',created_at:clock().toISOString()});
       states.set(id,{active:null,clips:{}});send({id,status:'media_only'});
     });
   }
   if(p.endsWith('/upload')){req.resume();return setTimeout(()=>send({id:'A',status:'media_only'}),700)}
   const id=p.split('/')[3],state=states.get(id);
   if(!state)return send({},404);
   if(p==='/api/analysis/'+id)return send({...rows.find(r=>r.id===id),media_manifest:{source_timeline:timeline,status:'ready',sources:[{quality:'original',status:'ready',url:p+'/video?quality=original',width:960,height:540,codec:'h264'}]}});
   if(p.endsWith('/clip-review'))return send(state);
   if(p.endsWith('/review-range'))return readBody(req,res,({start,end})=>{
     if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||start>=end||end>5)return send({},400);
     state.clips.take.review_range=[start,end];if(id==='A'){invalidate();history[0].current=current()}send(state);
   });
   if(p.endsWith('/lesson-check')&&id==='A'){
     if(req.headers['x-parent-pin']!=='1234')return send({},403);
     return readBody(req,res,({receipt,claim,disputed})=>{
       if(receipt!=='demo'||claim!=='priority'||typeof disputed!=='boolean')return send({},400);
       practice.direct_disputes=practice.disputed=disputed?[claim]:[];practice.historical=disputed;invalidate();send({});
     });
   }
   if(p.endsWith('/coach-history'))return send(id==='A'?history:[]);
   if(p.endsWith('/focus')){
     if(req.headers['x-parent-pin']!=='1234')return send({},403);
     if(id!=='A' && req.method!=='GET')return send({},404);
     if(req.method==='PUT')return readBody(req,res,v=>{
       if(!current()||v.receipt!=='demo'||v.index!==0)return send({},409);
       saved={...practice,text:v.text??practice.text,corrected:!!v.text};invalidate();send(saved);
     });
     if(req.method==='DELETE'){saved=null;invalidate()}
     return send({items:saved?[{...saved,course:'A',available:true,historical:!current(),disputed:practice.disputed}]:[],month:'2026-12',frames:[]});
   }
   const picture=p.match(/\/image\/([0-4])$/);
   if(picture){
     res.writeHead(200,{'Content-Type':'image/webp'});
     return res.end(fs.readFileSync(path.join(art,'ice-'+picture[1]+'.webp')));
   }
   return send({},404);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {base:'http://127.0.0.1:'+server.address().port,sample,work,server};
}
module.exports={start};
if(require.main===module)start(true).then(({base})=>{
  const url=base+'/review';
  console.log('合成演示已启动，关闭本窗口即可停止。\n'+url);
  if(process.platform==='win32' && process.argv.includes('--open')){
    require('node:child_process').execFile('explorer.exe',[url],{windowsHide:true},()=>{});
  }
});
