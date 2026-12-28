// 只连接本次启动的合成站，不接收家庭服务地址。
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {start}=require('./synthetic.cjs');
const browserOptions={executablePath:process.env.STUDIO_CHROME||undefined,viewport:{width:390,height:844},locale:'zh-CN'};

async function run({base,sample,work},test){
  const context=await chromium.launchPersistentContext('',{...browserOptions,hasTouch:true,isMobile:true});
  const p=await context.newPage();
  const writes=[],fail=[];
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>fail.push(e.message));
  p.on('request',r=>{
    if(!['GET','HEAD'].includes(r.method()))writes.push(r.url().replace(base,''));
    if(/^https?:/.test(r.url())&&!r.url().startsWith(base+'/'))fail.push('非演示站请求');
  });
  const el=s=>p.locator(s);
  const button=name=>p.getByRole('button',{name,exact:true});
  const click=name=>button(name).click();
  async function choose(name){
    await el('.mode-selector').click();
    await click(name);
    await el('.view-sheet').waitFor({state:'hidden'});
  }
  async function until(predicate,arg){
    const end=Date.now()+12000;
    while(!await p.evaluate(predicate,arg)){
      if(Date.now()>end)throw Error('等待超时：'+predicate);
      await delay(40);
    }
  }
  async function snap(name){
    await p.evaluate(()=>Promise.all(document.getAnimations()
      .filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
    await p.screenshot({path:path.join(work,name+'.png')});
  }
  try{
    await test({base,sample,p,el,button,click,choose,until,snap,writes});
    assert.deepEqual(fail,[]);
    console.log(test.name,'通过',writes);
  }catch(error){
    await p.screenshot({path:path.join(work,test.name+'-error.png')}).catch(()=>{});
    throw error;
  }finally{await context.close()}
}

async function tasks({base,sample,p,el,button,click,choose,until,snap,writes}){
  await p.goto(base+'/review');
  await el('.today-focus').waitFor();
  await until(()=>document.querySelector('video')?.readyState>=2);
  await snap('today');
  await choose('陪练长辈');
  await snap('elder');
  await p.reload();
  await el('.easy-add').waitFor();
  const picker=p.waitForEvent('filechooser');
  await click('从相册选视频');
  await (await picker).setFiles(sample);
  await el('.pick-video video').waitFor();
  await until(()=>document.querySelector('.pick-video video')?.readyState>=2);
  await snap('preview');
  // 暂停回执后的片库请求，成功页不能被后到的加载状态替换。
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  const refresh=p.waitForRequest('**/api/skaters/');
  await p.route('**/api/skaters/',async route=>{await gate;await route.continue()},{times:1});
  await button('保存到家庭片库').evaluate(b=>{b.click();b.click()});
  await el('.easy-confirm').getByText('正在确认保存…').waitFor();
  await p.goBack();
  try{
    await refresh;
    await el('.saved-video').waitFor();
    assert.deepEqual(writes,['/api/analysis/upload']);
    await snap('success');
  }finally{release()}

  await choose('小朋友');
  await el('.film-cover').waitFor();
  await snap('child');
  await el('.film-cover').click();
  await click('播放');
  await until(()=>document.querySelector('video')?.currentTime>.1);
  await click('暂停');
  await click('收藏到本机');
  await snap('watch');
  await click('取消收藏');
  await p.goBack();
  await el('.simple-home').waitFor();

  await p.goto(base+'/analysis/A');
  await el('.simple-home').waitFor();
  await choose('家长');
  await el('.film-cover').click();
  await el('.review-tabs').waitFor();
  await el('.action-dock button').first().waitFor();
  await until(()=>document.querySelector('.studio-player video')?.readyState>=2);
  await snap('review');
  const video=el('.studio-player video'), old=await video.elementHandle();
  const at=async t=>until(t=>Math.abs(document.querySelector('.studio-player video').currentTime-t)<.001,t);
  const actions=el('.action-dock button');
  await actions.nth(1).click();
  await at(3);
  await p.getByText('当前动作还没有评价。').waitFor();
  await actions.first().click();
  await at(1);
  await button('下一原帧').click();
  await at(25/24);
  await click('上一原帧');
  await at(1);
  await el('.review-tabs').evaluate(el=>{for(let i of [1,0,2,1,0,1,2])el.children[i].click()});
  assert(await old.evaluate(v=>v===document.querySelector('.studio-player video')));
  await at(1);
  await click('证据');
  await snap('evidence');
  await click('练法');
  await snap('drill');

  await click('进入家长模式后采纳');
  await snap('pin');
  await p.goBack();
  await el('.studio-pin').waitFor({state:'hidden'});
  await click('进入家长模式后采纳');
  await el('.studio-pin input').fill('0000');
  await click('验证家长 PIN');
  await el('.studio-pin [role=alert]').waitFor();
  await el('.studio-pin input').fill('1234');
  await click('验证家长 PIN');
  await click('采纳为下次训练重点');
  await click('今天一起练');
  await p.getByText('今天的练习已确认，可以切换给家人看。').waitFor();
  await choose('小朋友');
  await el('.task-link small').waitFor();
  await snap('confirmed');
  await choose('陪练长辈');
  await el('.task-link small').waitFor();
  await p.reload();
  await el('.easy-add').waitFor();
  assert.equal(await el('.task-link small').count(),0);
  await choose('家长');
  await el('.film-cover').click();
  await click('练法');
  await button('进入家长模式后采纳').waitFor();
}

async function devices({base,sample,p,el,button,click,choose,until,snap,writes}){
  const sizes=[[320,640],[360,740],[390,844],[844,390],[820,1180],[1180,820],[1440,960]];
  async function resize(width,height){
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'整页横向溢出：'+width+' '+p.url());
  }
  async function check(name,targets=false){
    for(const [w,h] of sizes){
      await resize(w,h);
      if(targets){
        const bad=await el('.family :is(a:not(.skip),button,select,input[type=range]):visible')
          .evaluateAll(ls=>ls.filter(x=>x.offsetHeight<48||x.offsetWidth<48).map(x=>[x.textContent,x.offsetWidth,x.offsetHeight]));
        assert.deepEqual(bad,[]);
      }
      if([390,820,1180,1440].includes(w))await snap(name+'-'+w);
    }
    await resize(390,844);
  }
  await p.goto(base+'/offline.html');
  const manifest=await p.evaluate(async()=>{
    for(const name of ['icebuddy-shell-v1','icebuddy-studio-offline-v1','icebuddy-studio-offline-v2','other-app'])await caches.open(name);
    return fetch('/site.webmanifest').then(r=>r.json());
  });
  assert.equal(manifest.id,'/home');assert.equal(manifest.start_url,'/review');
  await p.goto(base+'/review');
  await el('.film-cover').waitFor();
  await check('home');
  const cdp=await p.context().newCDPSession(p);
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await until(()=>!!navigator.serviceWorker.controller);
  assert.deepEqual((await p.evaluate(()=>caches.keys())).sort(),['icebuddy-studio-offline-v3','other-app']);
  const {installabilityErrors}=await cdp.send('Page.getInstallabilityErrors');
  console.log('install',installabilityErrors);
  assert.deepEqual(installabilityErrors,[]);
  await el('.family-nav').getByText('成长').click();
  await el('.pair-grid').waitFor();
  await check('growth');
  await click('对照两段原片');
  await click('取消');
  assert.equal(writes.length,0);
  await el('.family-nav').getByText('今日').click();
  await el('.film-cover').click();
  await el('.action-dock button').first().waitFor();
  const timeline=el('.ice-media-timeline input'), video=el('.studio-player video');
  await timeline.press('End');
  await timeline.press('Home');
  await timeline.click({position:{x:140,y:12}});
  await until(()=>document.querySelector('.studio-player video')?.currentTime>0.1);
  const time=await video.evaluate(v=>v.currentTime);
  assert(Math.abs(Number(await timeline.inputValue())-time)<.01);
  assert.equal(await timeline.evaluate(x=>getComputedStyle(x).transitionDuration),'0s');
  assert.equal(await el('.review-tabs i').evaluate(x=>getComputedStyle(x).transitionDuration),'0.18s');
  await timeline.blur();
  await check('review');
  assert.equal(await video.evaluate(v=>v.currentTime),time);
  await p.emulateMedia({reducedMotion:'reduce',colorScheme:'dark'});
  await click('练法');
  assert.equal(await el('.review-tabs i').evaluate(x=>getComputedStyle(x).transitionDuration),'0s');
  assert.equal(await el('.focus-pane').evaluate(x=>getComputedStyle(x).animationName),'none');
  await snap('dark');
  await p.emulateMedia({reducedMotion:'no-preference',colorScheme:'light'});
  await click('证据');
  await check('evidence');
  await p.goto(base+'/analysis/A?clip=take&revision=one&frame=1');
  await until(()=>Math.abs(document.querySelector('.studio-player video')?.currentTime-1)<.001);
  await choose('小朋友');
  await el('.film-cover').waitFor();
  await check('kid',true);
  await choose('陪练长辈');
  await el('.easy-add').waitFor();
  // 仅模拟系统有拍摄入口。相机权限与实际录制仍需真机检查。
  await p.addInitScript(()=>{
    if(!('capture' in HTMLInputElement.prototype))Object.defineProperty(HTMLInputElement.prototype,'capture',{value:'',writable:true});
  });
  await p.reload();
  await button('拍视频').waitFor();
  const camera=p.waitForEvent('filechooser');
  await click('拍视频');
  const chooser=await camera;
  assert.equal(await chooser.element().getAttribute('capture'),'environment');
  await chooser.setFiles([]);
  assert.equal(await el('.pick-video video').count(),0);
  await check('older',true);
  await el('.mode-selector').click();
  await el('.view-sheet select').selectOption('other');
  await el('.simple-home h1').filter({hasText:'小雪'}).waitFor();
  assert.equal(await el('.thumb').count(),0);
  await el('.mode-selector').click();
  await el('.view-sheet select').selectOption('ice');
  await el('.simple-home h1').filter({hasText:'小冰'}).waitFor();
  const upload=el('input[aria-label=选择训练视频]');
  await upload.setInputFiles(sample);
  await el('.pick-video video').waitFor();
  await until(()=>document.querySelector('.pick-video video')?.readyState>=2);
  await check('adding',true);
  const save=button('保存到家庭片库');
  const original=await el('.pick-video video').elementHandle();
  await p.context().setOffline(true);
  await el('.connection').waitFor();
  assert(await save.isDisabled());
  assert.equal(await el('.pick-video video').count(),1);
  await p.context().setOffline(false);
  await el('.connection').waitFor({state:'hidden'});
  await until(()=>!!document.querySelector('.easy-confirm button:enabled'));
  assert(await original.evaluate(v=>v.isConnected&&v.currentSrc.startsWith('blob:')));
  assert.equal(writes.length,0);
  await p.route('**/api/analysis/upload',r=>r.fulfill({status:503,json:{}}));
  await save.click();
  await el('.easy-confirm [role=alert]').filter({hasText:'保存结果还不确定'}).waitFor();
  assert(await save.isDisabled());
  assert.deepEqual(writes,['/api/analysis/upload']);
  const cached=await p.evaluate(async()=>Promise.all((await caches.keys()).map(async k=>
    (await (await caches.open(k)).keys()).map(q=>new URL(q.url).pathname))));
  assert.deepEqual(cached.flat().sort(),['/brand.svg','/offline.html']);
  await p.context().setOffline(true);
  await p.reload();
  await p.getByText('暂时连不到训练室').waitFor();
  await p.context().setOffline(false);
  await p.getByText('重新连接').click();
  await el('.easy-add').waitFor();
  assert.equal(writes.length,1);
}

async function standalone({work,base}){
  for(let i=0;i<2;i++){
    const url=base+(i?'/home':'/review');
    const context=await chromium.launchPersistentContext(path.join(work,'standalone'),{
      ...browserOptions,args:['--app='+url]
    });
    try{
      const p=context.pages()[0]||await context.newPage();
      p.setDefaultTimeout(12000);
      if(p.url()!==url)await p.goto(url);
      await p.locator('.mode-selector').waitFor();
      assert.equal(p.url(),base+'/review');
      assert(await p.evaluate(()=>matchMedia('(display-mode: standalone)').matches));
      if(!i){
        await p.locator('.mode-selector').click();
        await p.getByRole('button',{name:'陪练长辈'}).click();
      }
      await p.locator('.easy-add').waitFor();
    }finally{await context.close()}
  }
  console.log('Chromium 独立窗口旧图标重开通过');
}

async function main(){
  const site=await start(false);
  console.log('截图：',site.work);
  try{
    await run(site,tasks);
    await run(site,devices);
    await standalone(site);
  }finally{site.server.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
