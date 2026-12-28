// 仅使用本次生成的片源、内存服务和三个独立的浏览器上下文。
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {start}=require('./synthetic.cjs');
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const click=(p,name)=>button(p,name).click();
const twice=b=>b.evaluate(e=>{e.click();e.click()});
const snap=async(p,work,file)=>{
  await p.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),file);
  await p.screenshot({path:path.join(work,file+'.png')});
};
async function check(){
  let day=0;
  const {base,server,work,sample}=await start(false,true,()=>new Date(Date.now()+day*86400000));
  console.log('截图：',work);
  const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROME||undefined});
  const writes=[],errors=[],pages=[];
  async function open(view){
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN'});
    pages.push(p);p.setDefaultTimeout(30000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{
      const route=r.url().slice(base.length);
      if(/^https?:/.test(r.url())&&!r.url().startsWith(base+'/'))errors.push('站外请求');
      if(view!=='parent'&&(/coach-history|clip-review|verify-pin/.test(route)||r.headers()['x-parent-pin']))errors.push('简版越权');
      if(!['GET','HEAD'].includes(r.method()))writes.push(r.method()+' '+route);
    });
    await p.addInitScript(view=>localStorage.setItem('icebuddy.studio.view',view),view);
    await p.goto(base+'/review');return p;
  }
  try{
    const elder=await open('elder'),kid=await open('child'),p=await open('parent');
    await kid.getByText('成长相册').tap();
    await kid.locator('.album-grid a').nth(2).waitFor();
    const initialAlbum=await kid.locator('.album-grid').elementHandle();
    await kid.route('**/api/analysis/?**',r=>r.fulfill({status:503,json:{}}),{times:1});
    await kid.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await kid.getByText(/连不到家庭设备/).waitFor();
    assert(await initialAlbum.evaluate(e=>e.isConnected&&e.children.length===3));
    const pick=elder.waitForEvent('filechooser');await click(elder,'从相册选视频');await(await pick).setFiles(sample);
    await elder.locator('.easy-confirm').waitFor();
    await elder.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await elder.locator('.easy-confirm button:enabled').waitFor();await twice(button(elder,'保存到家庭片库'));
    await elder.getByText('视频已保存').waitFor();assert.deepEqual(writes,['POST /api/analysis/upload']);
    const reload=kid.waitForResponse(r=>r.url().includes('/api/analysis/?'));
    await kid.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await reload;
    await kid.getByText(/连不到家庭设备/).waitFor({state:'hidden'});
    await kid.locator('a[href="/watch/sample-3"]').waitFor();assert(await initialAlbum.evaluate(e=>e.isConnected));
    await kid.locator('a[href="/watch/sample-3"]').tap();
    const playing=kid.locator('.family-watch video');
    await playing.evaluate(async v=>{v.muted=true;await v.play()});
    await kid.waitForFunction(()=>document.querySelector('.family-watch video')?.currentTime>0);
    assert.match(await playing.evaluate(v=>v.currentSrc),/analysis\/sample-3\/video/);
    const same=await playing.elementHandle();
    await kid.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    assert(await same.evaluate(v=>v.isConnected&&!v.paused));
    await kid.goto(base+'/album');await click(kid,'下一个');await kid.getByText('2 / 4').waitFor();
    await p.reload();await p.getByText('新保存的合成视频',{exact:false}).first().waitFor();
    await p.locator('.today-focus').filter({hasText:'AI 建议'}).waitFor();
    assert.match(await p.locator('.today-focus').getAttribute('href'),/analysis\/A\?clip=take&revision=one&frame=1/);
    await p.locator('.today-focus').click();const video=p.locator('.studio-player video');
    const at=t=>p.waitForFunction(t=>Math.abs(document.querySelector('.studio-player video')?.currentTime-t)<.002,t);
    await at(1);await click(p,'分析');const old=await video.elementHandle();
    await p.locator('.key-point .cite-frame').first().click();await at(0);
    await p.locator('.key-point .cite-frame').last().click();await at(1);
    assert(await old.evaluate(v=>v===document.querySelector('.studio-player video')));
    await p.locator('.film-bed img').first().waitFor();
    const strip=p.locator('.filmstrip input'),rect=await strip.boundingBox();
    await p.mouse.move(rect.x+15,rect.y+12);await p.mouse.down();await p.mouse.move(rect.x+rect.width*.67,rect.y+12);
    await p.locator('.filmstrip output img').waitFor();await at(1);
    const chosen=Number(await strip.inputValue());assert(chosen>2);await p.mouse.up();await at(chosen);
    await p.locator('.filmstrip output').waitFor({state:'hidden'});
    await click(p,'循环');await button(p,'取消循环').waitFor();await click(p,'取消循环');
    if(!await video.evaluate(v=>v.paused))await click(p,'暂停');
    await click(p,'练法');await click(p,'进入家长模式后采纳');await p.locator('.studio-pin input').fill('1234');await click(p,'验证家长 PIN');
    await click(p,'采纳为下次训练重点');
    const url=base+'/api/skaters/ice/practice-today',get=()=>p.request.get(url);
    const initial=(await get()).headers().etag;
    assert.equal((await kid.request.delete(url,{headers:{'If-Match':initial}})).status(),403);
    const publish=async(text,update=false)=>{
      await p.locator('.publish-brief input').fill(text);
      await twice(button(p,update?'更新家庭提醒':'发布给家人'));
      await p.getByText('家人今天看到：'+text).waitFor();
    };
    async function readSimple(text){
      for(const q of [elder,kid]){
        const response=q.waitForResponse(url);await q.goto(base+'/review');
        const r=await response;assert.equal(r.headers()['cache-control'],'no-store');const value=await r.json();
        if(!text){assert.equal(value,null);await q.locator('.task-link').first().waitFor();assert.equal(await q.locator('.task-link small').count(),0)}
        else{assert.deepEqual(Object.keys(value).sort(),['day','skater_id','text']);assert.equal(value.text,text);await q.locator('.task-link small').filter({hasText:text}).waitFor()}
        assert(!await q.evaluate(()=>JSON.stringify(localStorage).includes('1234')));
      }
    }
    console.log('开始核对发布');
    const invalid=await p.request.put(url,{headers:{'X-Parent-Pin':'1234','If-Match':initial},
      data:{course:'A',clip:'take',index:0,kind:'ai',receipt:'demo',revision:'old',range:[0,2],day:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),text:'过期来源'}});
    assert.equal(invalid.status(),409);
    await publish('双臂展开，稳稳滑出去');await readSimple('双臂展开，稳稳滑出去');
    assert.equal((await p.request.delete(url,{headers:{'If-Match':initial,'X-Parent-Pin':'1234'}})).status(),412);
    await publish('稳住，再收手',true);await readSimple('稳住，再收手');
    await snap(kid,work,'child');await snap(elder,work,'elder');
    await click(p,'撤回家庭提醒');await p.getByText('已撤回家庭提醒。').waitFor();await readSimple(null);
    await publish('看落冰');await click(p,'分析');await p.getByText('完整发现与逐句核对').click();
    await click(p,'这句看错了 · 下次先关注');await button(p,'撤销标错 · 下次先关注').waitFor();await readSimple(null);
    await click(p,'撤销标错 · 下次先关注');await button(p,'这句看错了 · 下次先关注').waitFor();await readSimple(null);
    await click(p,'练法');await publish('看落冰');day=1;assert.equal(await(await get()).json(),null);day=0;await readSimple(null);
    assert.equal(writes.filter(v=>v.startsWith('PUT')&&v.endsWith('practice-today')).length,4);
    await p.getByLabel('更正训练重点').fill('稳定滑出');await click(p,'保存更正');await p.getByText('更正已保存。').waitFor();
    await click(p,'撤回训练重点');await p.getByText('训练重点已撤回。').waitFor();
    console.log('独立上传、来源、同播放器、发布、更新、撤回、异议、过期、更正通过');
    await click(p,'返回');await p.getByText('添加视频').click();
    const field=p.locator('.upload-fields').getByRole('combobox',{name:/练习档案/});
    await field.selectOption('other');await p.locator('.mode-selector').filter({hasText:'小雪'}).waitFor();
    await field.selectOption('ice');await p.locator('.mode-selector').filter({hasText:'小冰'}).waitFor();
    const input=p.getByLabel('选择训练视频',{exact:true});
    await input.setInputFiles({name:'wrong.txt',mimeType:'text/plain',buffer:Buffer.from('demo')});
    await p.getByRole('alert').filter({hasText:'500 MB'}).waitFor();
    await input.setInputFiles(sample);await p.locator('.drop video').waitFor();
    await input.evaluate(el=>{
      const file=new File(['x'],'big.mp4',{type:'video/mp4'});
      Object.defineProperty(file,'size',{value:501*1024*1024});
      Object.defineProperty(el,'files',{configurable:true,value:[file]});
      el.dispatchEvent(new Event('change',{bubbles:true}));
    });
    await p.getByRole('alert').filter({hasText:'500 MB'}).waitFor();
    assert(await button(p,'保存到家庭片库').isDisabled());
    assert.equal(writes.filter(v=>v.endsWith('/upload')).length,1);
    await click(p,'返回');await p.locator('.film-cover').click();await click(p,'练法');await button(p,'进入家长模式后采纳').waitFor();
    console.log('旧来源拒绝、错格式、超限大小和上传表单换档重新锁定通过');
    await extra({p,base,work,writes,snap});
    assert.deepEqual(errors,[]);assert(!writes.some(v=>/coach\/(review|send)|analyze/.test(v)));
    for(const q of pages)assert(!await q.evaluate(()=>JSON.stringify(localStorage).includes('1234')));
    console.log('完成',writes);
  }catch(e){for(const [i,p] of pages.entries())await p.screenshot({path:path.join(work,'error-'+i+'.png')}).catch(()=>{});throw e}
  finally{await browser.close();server.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1});
async function extra({p,base,work,writes,snap}){
  const go=path=>p.goto(base+path);
  const select=async who=>{await p.locator('.mode-selector').click();await p.locator('.view-sheet select').selectOption(who)};
  const called=[];p.on('request',r=>called.push(new URL(r.url()).pathname));
  await select('other');await p.locator('.mode-selector').filter({hasText:'小雪'}).waitFor();
  called.length=0;await go('/analysis/A?clip=take&revision=one&frame=1');
  await p.getByText('这段视频不属于当前档案。',{exact:false}).first().waitFor();
  assert(!called.some(r=>r.includes('/A/video')||r.includes('clip-review')));
  await select('ice');await p.locator('.today-focus').waitFor();
  let release;const gate=new Promise(r=>{release=r});
  await p.route('**/api/analysis/A',async r=>{await gate;await r.continue()},{times:1});
  const late=p.waitForRequest('**/api/analysis/A');await p.locator('.film-cover').click();await late;
  await select('other');release();await p.locator('.mode-selector').filter({hasText:'小雪'}).waitFor();
  assert.equal(await p.locator('video,.key-point').count(),0);await select('ice');
  await p.locator('.today-focus').filter({hasText:'AI 建议'}).waitFor();await snap(p,work,'parent');
  const history='**/api/analysis/A/clip-review/coach-history';
  for(const [status,label] of [[503,'读取失败'],[200,'暂无评价']]){
    await p.route(history,r=>r.fulfill({status,json:[]}));await go('/review');
    await p.locator('.today-focus').filter({hasText:label}).waitFor();await p.unroute(history);
  }
  await p.route('**/api/analysis/A/clip-review',async r=>{
    const response=await r.fetch(),data=await response.json();data.clips.take.frames[1].seek_time=null;
    await r.fulfill({response,json:data});
  },{times:1});
  await go('/analysis/A');await p.locator('.film-bed img').first().waitFor();
  await p.locator('.key-point .cite-frame').last().click();await p.locator('.frame-view[open]').waitFor();
  assert.equal(await p.locator('.studio-player video').evaluate(v=>v.currentTime),0);await click(p,'关闭原帧');
  await p.route(history,async r=>{
    const response=await r.fetch(),[item]=await response.json();item.mode='still_images';item.practice.sources=['静帧'];
    await r.fulfill({response,json:[item]});
  });await go('/analysis/A');await p.getByText('AI 推断 · 静帧',{exact:true}).first().waitFor();await p.unroute(history);
  const count=writes.length;await go('/compare/B/A');await p.getByText('打开已有对比').waitFor();
  await p.locator('.matched-frames button').first().click();
  assert.equal(await p.locator('.frame-view[open] img').evaluate(img=>getComputedStyle(img).objectFit),'contain');
  await click(p,'关闭原帧');await snap(p,work,'growth');
  await p.getByLabel('第一段原片').selectOption('C');await p.getByText(/独立记录/).waitFor();
  assert.equal(await p.locator('.matched-frames').count(),0);assert.equal(writes.length,count);
  await p.getByLabel('第一段原片').selectOption('B');await p.getByText('打开已有对比').click();
  await p.getByText('对比状态：已完成').waitFor();assert.equal(writes.length,count);
  await go('/compare/C/A');await click(p,'对照两段原片');assert.equal(writes.length,count);
  await twice(button(p,'确认创建对比任务'));await p.getByText('对比状态：等待生成').waitFor();
  assert.deepEqual(writes.slice(count),['POST /api/analysis/comparisons']);
  console.log('旧链接、迟到响应、空历史与失败、静态证据、静帧建议、已有对比和确认创建通过');
  await p.addInitScript(()=>Object.defineProperty(navigator,'connection',{value:{saveData:true,effectiveType:'2g'}}));
  const calls=[];
  await p.route('**/api/analysis/?**',async r=>{
    const query=new URL(r.request().url()).searchParams;
    const start=Number(query.get('offset')),limit=Number(query.get('limit'));calls.push([start,limit]);
    const list=Array.from({length:31},(_,i)=>({id:'sample-'+i,skater_id:'ice',note:'滑行 '+i,action_type:'滑行',media_status:'ready',created_at:'2026-11-10T10:00:00'}));
    await r.fulfill({json:list.slice(start,start+limit)});
  });
  called.length=0;await go('/library');await p.locator('.shelf-item').nth(23).waitFor();
  assert.equal(await p.locator('.shelf-item').count(),24);assert.deepEqual(calls,[[0,24]]);
  await twice(button(p,'加载更早的视频'));await p.locator('.shelf-item').nth(30).waitFor();
  assert.deepEqual(calls,[[0,24],[24,24]]);assert.equal(await p.locator('.shelf-item video').count(),0);
  assert(!called.some(path=>path.endsWith('/video')));await p.getByLabel('搜索视频').fill('没有这个动作');
  await click(p,'清除筛选');assert.equal(await p.locator('.shelf-item').count(),31);
  console.log('模拟省流 31 段：首屏 24，按需下一页 7，原片请求 0。');
  await go('/compare/B/A');await p.getByText('打开已有对比').waitFor();
  assert.equal(await p.getByLabel('第一段原片').inputValue(),'B');
  assert.equal(await p.getByLabel('第二段原片').inputValue(),'A');
  for(const bad of [{id:'B',skater_id:'other'},{id:'C',skater_id:'ice'},null]){
    await p.route('**/api/analysis/B',r=>r.fulfill({status:bad?200:404,json:{...bad,media_status:'ready'}}),{times:1});
    called.length=0;await go('/compare/B/A');await p.getByText(/当前档案无法回放/).waitFor();
    assert.equal(await p.locator('.pair-grid').count(),0);
    assert(!called.some(s=>/clip-review|comparisons|\/video$/.test(s)));
  }
  await click(p,'重新读取');await p.getByText('打开已有对比').waitFor();
  console.log('跨页指定原片与错档、错 ID、缺片阻断和重试通过');
}
