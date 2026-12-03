import {settings} from '../bridge/settings.mjs'
import {activityFor} from './activity.mjs'
// 你的院子在动作开始时调用一次。凭据只留在本机服务端。
export async function publishActivity(name){
  activityFor(name)
  const cfg=await settings()
  const res=await fetch('http://127.0.0.1:'+cfg.port+'/activity',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+cfg.token},
    body:JSON.stringify({name})})
  if(!res.ok)throw Error('动作未全部送达，请核对院子状态和桌面回执')
  return res.json()
}

