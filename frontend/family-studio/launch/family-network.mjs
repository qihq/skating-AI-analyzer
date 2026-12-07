import {execFileSync, spawnSync} from 'node:child_process';
const port = '9443', target = 'http://127.0.0.1:27881';
const read = (...args) => JSON.parse(execFileSync('tailscale', args, {encoding:'utf8',windowsHide:true}));
try {
  const self = read('status','--json');
  if (self.BackendState !== 'Running' || !self.Self?.DNSName) throw Error('请先在这台电脑上连接家庭 Tailscale 网络。');
  const config = read('serve','status','--json') || {};
  if (config.TCP?.[port] || Object.keys(config.Web ?? {}).some(k=>k.endsWith(':'+port)) || Object.values(config.AllowFunnel ?? {}).some(Boolean))
    throw Error('9443 已被使用，或这台电脑已有公网共享配置。为保护家庭视频，本次没有开通共享。');
  const home = await fetch(target+'/review',{signal:AbortSignal.timeout(3000)});
  if (!home.ok || !(await home.text()).includes('studio.webmanifest')) throw Error('请先双击「打开冰上训练室」。');
  const dns = self.Self.DNSName.replace(/\.$/,'');
  if (process.argv.includes('--check')) {console.log('家庭网已连接，9443 未被占用，训练室已就绪；未开启共享。');}
  else {
    console.log(`开启后，请在同一受信家庭网的手机或平板打开：https://${dns}:${port}/review`);
    console.log('仅当下方出现 Tailscale 提供服务的提示时，地址才生效。首次使用可能需要网络管理员启用 HTTPS。关闭本窗口或按 Ctrl+C 即停止此次共享。');
    const r=spawnSync('tailscale',['serve',`--https=${port}`,target],{stdio:'inherit'});
    if(r.error) throw r.error;
    process.exitCode=r.status??1;
  }
} catch(e) {console.error(e.message);process.exitCode=1;}
