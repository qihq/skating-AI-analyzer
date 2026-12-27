// 仅供设计评审。所有文字、画面与时间点均为合成示例。地址片段只切换静态画板。
const root = document.querySelector('#board');
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
const pic = (n, alt='合成滑冰画面') => `<img src="art/ice-${n}.webp" alt="${alt}">`;
const link = (to, body, cls='', label='') => `<a href="#${to}" class="${cls}" ${label ? `aria-label="${label}" title="${label}"` : ''}>${body}</a>`;
const chevron = icon('ChevronRight',17);
const items = [['today','House','今日'],['library','Film','片库'],['sessions','CalendarDays','课次'],['growth','Sprout','成长']];
function header(active) {
  return `<header class="bar"><div class="bar-body">
    ${link('today','<img src="art/mark.svg" alt="">IceBuddy','brand')}
    <nav>${items.map(([key,i,name])=>link(key,icon(i)+name,key===active?'active':'')).join('')}</nav>
    ${link('profile',`<b>冰</b>小冰 ${icon('ChevronDown',15)}`,'person')}
  </div></header>`;
}
const row = (to,n,title,info,suffix=chevron) => link(to,`${typeof n==='number'?pic(n):`<span class="row-icon">${icon(n,22)}</span>`}<div><strong>${title}</strong><small>${info}</small></div>${suffix}`,'row');
function today() {
  return `<div class="simple today">
    <div class="heading"><div><h1>今日训练</h1><small>12月27日　星期日</small></div>${link('upload',icon('Plus',19)+'添加视频','primary')}</div>
    ${link('review',`${pic(0)}<span class="hero-caption">${icon('Play',18)} 回看动作 <b>00:12</b></span>`,'hero')}
    ${link('review',`<div class="kicker">${icon('Target',17)} 今日重点</div><h2>滑出时，双臂多停一拍 ${chevron}</h2><p>落冰时双臂打开了，滑出时收得有点早。</p><small>AI 推断 · 周日跳跃练习 · 动作 1</small>`,'lead')}
    <div class="group"><h3>待分析</h3>${row('second',1,'周日跳跃练习 · 动作 2','还没送给 AI')}
    <div class="subhead"><h3>上次练习</h3>${link('sessions','全部课次'+chevron,'quiet')}</div>
    ${row('growth',4,'落冰后保持双臂打开','12月20日 · 家长已采纳')}</div>
  </div>`;
}
const historyRows = () => row('review',0,'周日跳跃练习','12月27日 · 动作 1')+row('growth',4,'落冰滑出练习','12月20日 · 动作 1');
const comparePics = () => `<div class="pair">${[[4,'12月20日','上次'],[0,'12月27日','这次']].map(([n,date,tag])=>link('compare',`<div>${pic(n)}<span>${icon('Play',13)}</span></div><small>${tag} · ${date}</small>`)).join('')}</div>`;
function growth() {
  return `<div class="simple growth">
    <div class="heading"><h1>成长记录</h1>${link('pick','落冰滑出'+icon('ChevronDown',17),'picker')}</div>
    <h3>两次落冰，放在一起看</h3>${comparePics()}
    <div class="observation"><div class="kicker">${icon('MessageSquareText',16)} 家长记录</div><h2>这次落冰时，双臂打开了</h2>
    <p>上次有只手垂了下来。这次双手更平了，但滑出时还是收得早。</p></div>
    ${link('compare',icon('ArrowLeftRight',18)+'对照看两段原片','primary wide')}
    <div class="subhead"><h3>练习足迹</h3>${link('sessions','全部课次'+chevron,'quiet')}</div>
    <div class="journal">${[['12.27','手臂打开后，试着多停一拍','AI 建议 · 待核对'],['12.20','落冰后保持双臂打开','家长已采纳'],['12.13','第一次记录落冰滑出','训练备注']].map(([d,t,m],i)=>link(i?'sessions':'practice',`<b>${d}</b><div><strong>${t}</strong><small>${m}</small></div>${chevron}`)).join('')}</div>
  </div>`;
}
let heldFrame = 'review';
function player(state) {
  const second = ['second','verify'].includes(state), later = !second && heldFrame==='frame5';
  const frame = second ? 1 : later ? 1 : 0;
  const time = second ? '07.600' : later ? '03.400' : '02.200';
  return `<div class="stage">
    <div class="movie">${pic(frame)}<div class="controls">
    ${link(second?'second':later?'review':'frame5',icon('Play',21),'play','查看另一张合成画面')}<b>00:${time}<span> / 00:12</span></b>
    <span class="desktop">${icon('StepBack',18)}${icon('StepForward',18)}</span>
    <span class="push">0.5×</span>${icon('Volume2',20)}${icon('Maximize',19)}</div></div>
    <div class="actionbar">${[['review','1','1.0–3.4'],['second','2','6.4–8.8']].map(([target,n,range],i)=>link(target,`动作 ${n}<span>${range} 秒</span>`,second===!!i?'chosen':'')).join('')}
      ${link('range',icon('Scissors',17)+'调范围','edit')}</div>
    <div class="film"><div class="frames">${[1,3,0,0,1,1,3,1,3,0,1,1,1,3,0,3].map(k=>pic(k,'')).join('')}</div>
      <i class="selection ${second?'later':''}"></i><i class="needle" style="left:${parseFloat(time)/12*100}%"></i></div>
    <div class="scale">${['00:00','00:03','00:06','00:09','00:12'].map(t=>`<span>${t}</span>`).join('')}</div>
    <div class="toolrow desktop">${icon('Repeat2',18)}循环本动作<span></span>${icon('PersonStanding',19)}骨架${icon('ChevronDown',14)}
    ${link('proof',icon('Images',18)+'动作分镜')}${link('more',icon('Ellipsis',20),'push','更多播放工具')}</div>
  </div>`;
}
function point(n,tag,title,body,f,time) {
  return `<div class="point"><div class="point-label">${tag}${link('check',icon('Ellipsis',20),'','核对这句或标错')}</div>
    <div class="point-body"><div><h3>${title}</h3><p>${body}</p></div>
    ${link(f===3?'review':'frame5',`${pic(n)}<small>${icon('Play',11)} F${f} · ${time} 秒</small>`,'reference')}</div></div>`;
}
function analysis() {
  return `<div class="byline">${icon('Sparkles',16)} AI 推断 · 视频与关键帧${link('proof','看依据'+chevron,'push')}</div>
    ${point(0,'做得好','落冰时，双臂打开了','双手向两侧伸展，顺势滑出。',3,'2.2')}
    ${point(1,'下次先练','双臂再多停一拍','刚滑出去，双手就往下收了。',5,'3.4')}
    <div class="limit">${icon('CircleHelp',16)} 看不清刀刃，无法判断用刃。</div>
    ${link('practice','看看怎么练'+icon('ArrowRight',18),'primary wide')}
    <div class="extras desktop">${link('check',icon('MessageSquareText',17)+'核对或标错')}${link('history',icon('History',17)+'历史回答')}</div>`;
}
function practice() {
  return `<div class="byline">${icon('Sparkles',16)} AI 建议 · 待家长核对${link('proof','看依据'+chevron,'push')}</div>
    <div class="instructions"><h2>双臂再多停一拍</h2><p>先练单脚滑出。双臂向两侧打开，心里数一拍，再慢慢放下。</p>
    <h3>${icon('Eye',18)} 下次看哪里</h3><p>回看落冰和滑出的画面。滑出时，双手还在身体两侧吗？</p></div>
    ${link('adopt',icon('Bookmark',18)+'采纳为下次重点','primary wide')}
    <div class="extras">${link('check',icon('MessageSquareText',17)+'核对或标错')}${link('sessions',icon('CalendarDays',17)+'查看课次')}</div>`;
}
function proof() {
  return `<div class="subhead"><h3>引用画面</h3>${link('story',icon('Images',16)+'跳跃分镜'+chevron,'quiet')}</div>
    <div class="stills">${[[3,'F1 · 1.0 秒','准备'],[0,'F3 · 2.2 秒','落冰'],[1,'F5 · 3.4 秒','滑出']].map(([n,f,l],idx)=>link(['frame1','review','frame5'][idx],`${pic(n)}<b>${l}</b><small>${f}</small>`)).join('')}</div>
    <div class="source-list">${link('history',icon('Video',18)+'视频回答'+chevron)}${link('history',icon('Images',18)+'关键帧回答'+chevron)}${link('pose',icon('PersonStanding',19)+'骨架与测量<span>无法判断用刃</span>'+chevron)}</div>
    ${link('check',icon('CircleCheck',18)+'核对这段画面','primary wide')}`;
}
function review(state) {
  const second=['verify','second'].includes(state);
  const selected=['practice','proof'].includes(state)?state:'review';
  return `<div class="workspace">
    <div class="review-title">${link('today',icon('ChevronLeft',23),'','返回今日')}<h1>周日跳跃练习</h1><small>12月27日 · 小冰</small>${link('more',icon('Ellipsis',23),'','更多复盘操作')}</div>
    <div class="columns">${player(state)}<section class="side">
    <div class="tabs">${[['review','分析'],['practice','练法'],['proof','证据']].map(([s,name])=>link(second?'second':s==='review'&&heldFrame==='frame5'?'frame5':s,name,s===selected?'selected':'')).join('')}</div>
    <div class="answers">${second?`<div class="instructions"><h2>动作 2 还没有评价</h2><p>已选 6.4 至 8.8 秒。先看清要发送的画面，再决定是否交给 AI。</p></div>${link('verify',icon('ShieldCheck',18)+'核对发送内容','primary wide')}`:selected==='practice'?practice():selected==='proof'?proof():analysis()}</div>
    </section></div></div>`;
}
const sheets = {
  profile:['小冰 · 家庭档案','切换练习档案','家长模式','外观与主屏幕安装','高级工具与诊断'],
  story:['跳跃分镜','起跳、收紧、最高点、空中旋转 · 未确认','落冰 · F3 · 人工标记','查看原自动候选　／　撤销人工标记'],
  range:['调整动作范围','动作 1　1.000 至 3.400 秒','用当前帧设为起点　／　设为终点','查看自动分镜　／　调整关键帧','预览范围后再保存'],
  more:['复盘工具','原片信息与备注','逐帧、倍速与画质','选人、重选与骨架','历史回答与送审记录'],
  verify:['发送前核对','动作 2 · 6.400 至 8.800 秒','仅关键帧 · 3 张原画，不含视频和声音','接收方：示例服务 · 示例模型','含随图说明，画面中可能有旁人。','使用订阅次数 · 尚未授权'],
  check:['人工核对','选择对应的一句，回看引用的原画。','做得好 · F3','下次先练 · F5','可以标记「这句看错了」，也可以撤销。'],
  history:['原始回答 · 动作 1','视频：落冰时双臂向两侧打开。','关键帧：F3 双臂打开，F5 双手下收。','综合建议：滑出时双臂再多停一拍。','以上均为模拟回答。'],
  pose:['骨架与测量','这帧没有可核对的骨架。','保留原画，不显示角度或用刃结论。'],
  frame1:['准备 · F1','1.000 秒 · 引用画面'],
  adopt:['家长确认','采纳：双臂再多停一拍','关联周日跳跃练习 · 动作 1','需要进入家长模式才能保存。'],
  upload:['添加视频','练习档案 · 小冰','关联课次 · 12月27日','保存到家庭片库不会自动发送给 AI。'],
  pick:['选择动作','落冰滑出 · 家长标记','其他动作 · 暂无可对照记录'],
  compare:['落冰滑出 · 家长标记','上次和这次都选在落冰时。','这两张图只能说明当时的姿态，不能证明每次都做到了。']
};
function sheet(key) {
  const [title,...contents]=sheets[key];
  const prev = {verify:'second',upload:'today',adopt:'practice',compare:'growth',pick:'growth',profile:'today',frame1:'proof',pose:'proof',story:'proof'}[key]||'review';
  return `<div class="scrim"><section role="dialog" aria-label="${title}"><div class="subhead"><h2>${title}</h2>${link(prev,icon('X',22),'','关闭')}</div>
    ${key==='compare'?comparePics():key==='verify'?`<div class="stills">${[3,1,0].map(k=>pic(k)).join('')}</div>`:key==='frame1'?pic(3):key==='story'?pic(0):''}
    ${contents.map(t=>`<p>${t}</p>`).join('')}${link(prev,key==='verify'?'暂不发送':'返回查看','primary wide')}</section></div>`;
}
function render() {
  const k = location.hash.slice(1)||'today';
  const active = ['compare','pick','growth'].includes(k)?'growth':['profile','upload','today'].includes(k)?'today':['sessions','library'].includes(k)?k:'review';
  const list = active==='library'?`<h1>视频片库</h1><div class="subhead"><h3>原始视频</h3>${link('upload',icon('Plus',16)+'添加视频','quiet')}</div>${historyRows()}<h3>动作片段</h3>${row('second',1,'周日跳跃练习 · 动作 2','6.4 至 8.8 秒')}`:`<h1>训练课次</h1><h3>下次重点</h3>${row('practice','Target','落冰后保持双臂打开','上次采纳 · 12月20日')}<h3>课次记录</h3>${historyRows()}${row('growth','CalendarDays','第一次记录落冰滑出','12月13日')}`;
  if (['review','frame5','second','today'].includes(k)) heldFrame=k;
  const panel = ['story','pose','frame1'].includes(k)?'proof':k==='adopt'?'practice':k;
  root.className=active;
  root.innerHTML=header(active==='review'?'library':active)+(active==='today'?today():active==='growth'?growth():active==='review'?review(panel):`<div class="simple list">${list}</div>`)+(Object.hasOwn(sheets,k)?sheet(k):'');
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',render);
render();
