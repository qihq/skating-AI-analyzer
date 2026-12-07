import {execFileSync} from 'node:child_process';
const family=process.env.STUDIO_CONTAINER||'skating-family-studio-27881-r3', url='http://127.0.0.1:27881';
const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',windowsHide:true}).trim();
try {
  docker('start',family);
  let ready=false;
  for(let i=0;i<75&&!ready;i++){
    try{const [p,h]=await Promise.all(['/review','/api/health'].map(r=>fetch(url+r,{signal:AbortSignal.timeout(2000)})));ready=p.ok&&h.ok&&(await p.text()).includes('studio.webmanifest')}catch{}
    if(!ready)await new Promise(r=>setTimeout(r,800));
  }
  if(!ready)throw Error('家庭设备未就绪。');
  console.log(url+'/review');
}catch(e){console.error('请确认 Docker Desktop 和家庭复盘服务可以启动。',e.message);process.exitCode=1}
