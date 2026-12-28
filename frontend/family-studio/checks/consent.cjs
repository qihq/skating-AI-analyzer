// 合成素材与模拟回执。拦截全部评价请求，不连接模型或家庭服务。
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const {start}=require('./synthetic.cjs');
const path=require('node:path');
async function run(){
  const {base,server,work}=await start(false);
  console.log('截图：',work);
  const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROME||undefined});
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,serviceWorkers:'block'});
  p.setDefaultTimeout(14000);
  const sent=[],errors=[],states={};
  const endpoint='/api/analysis/A/clip-review/take/coach';
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==base){errors.push('出现站外请求');return route.abort()}
    if(url.pathname==='/api/analysis/A/clip-review')return route.fetch().then(async response=>{
      const state=await response.json(),clip=state.clips.take;
      clip.review_rows.one=clip.revisions.one.rows;
      return route.fulfill({response,json:state});
    });
    if(url.pathname!==endpoint)return route.continue();
    if(req.method()==='POST'){
      const {mode,approved,fingerprint}=req.postDataJSON();
      if(!approved||req.headers()['x-coach-send-secret']!=='demo-only'||fingerprint!==mode)errors.push('授权与预览不一致');
      sent.push(mode);states[mode]=mode==='video'?'claimed':'saved';
      return route.fulfill({json:{fingerprint,status:states[mode]}});
    }
    const mode=url.searchParams.get('mode');
    return route.fulfill({json:{mode,range:[0,2],fingerprint:mode,status:states[mode]||'ready',recipient:'本机模拟',model:'合成回执',checks:{},
      request_fen:null,remaining_calls:2,used_calls:0,video:mode==='video'?{time:0,end:5,sha:'sample',url:'/api/analysis/A/video'}:null,
      pictures:mode==='still_images'?[0,1].map(index=>({index,time:index,sha:String(index),url:'/api/analysis/A/clip-review/take/image/'+index})):[]}});
  });
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const box=p.locator('#coach-review'),approve=box.getByRole('checkbox'),secret=box.getByLabel('家长外发口令');
  const submit=box.getByRole('button',{name:'确认并发送评价'});
  const send=async()=>{
    await approve.check();await secret.fill('demo-only');
    await submit.evaluate(el=>{el.click();el.click()});
  };
  try{
    await p.goto(base+'/analysis/A');await click('证据');await click('AI 评价：预览或查看');
    await approve.waitFor();assert(await approve.isDisabled());assert(await submit.isDisabled());
    const select=box.getByLabel('送审素材');await select.selectOption('still_images');
    await approve.check();await secret.fill('demo-only');await select.selectOption('video');
    assert.equal(await secret.inputValue(),'');assert(await approve.isDisabled());assert.deepEqual(sent,[]);
    await box.getByTestId('coach-outbound-video').evaluate(v=>{v.muted=true;return v.play()});
    await send();await click('读取已保存结果');await box.getByText('读取已保存结果').waitFor();assert.deepEqual(sent,['video']);
    await select.selectOption('still_images');await send();await submit.waitFor({state:'hidden'});
    await p.reload();await click('证据');await click('AI 评价：预览或查看');await box.getByText('读取已保存结果').waitFor();
    assert.deepEqual(sent,['video','still_images']);assert.deepEqual(errors,[]);
    assert(!await p.evaluate(()=>[localStorage,sessionStorage].some(s=>JSON.stringify(s).includes('demo-only'))));
    console.log('未看完不可发、切素材清空授权、短片和静帧各一次、结果未明重读和刷新不重发通过');
  }catch(e){console.error(errors);await p.screenshot({path:path.join(work,'failed.png')});throw e}
  finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
