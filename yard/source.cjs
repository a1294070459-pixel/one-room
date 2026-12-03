'use strict'
const {readFile}=require('node:fs/promises')
const {resolve,dirname,join}=require('node:path')
const {homedir}=require('node:os')

function runtimeFile(){
  return process.env.ONE_ROOM_YARD_RUNTIME || join(process.env.DSH_HOME || join(homedir(),'.dsh'),'dsh-pet','yard-runtime.json')
}
function localPath(value,base){
  if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\?#\x00-\x20]/.test(value))throw Error('院子路径无效')
  const url=new URL(value,base)
  if(url.origin!==base.origin)throw Error('院子路径无效')
  return url.href
}
async function readSource(file=process.env.ONE_ROOM_YARD_CONFIG || runtimeFile(),signal){
  const cfg=JSON.parse((await readFile(file,{encoding:'utf8',signal})).replace(/^\uFEFF/,''))
  const base=new URL(cfg.baseUrl)
  if(base.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(base.hostname)||base.username||base.password||base.search||base.hash||base.pathname!=='/')throw Error('院子需要本机 HTTP 地址')
  let keyFile=null
  if(cfg.keyFile!==undefined){
    if(typeof cfg.keyFile!=='string'||!cfg.keyFile.trim())throw Error('密钥文件配置无效')
    keyFile=resolve(dirname(file),cfg.keyFile)
  }
  const activityMap=cfg.activityMap??{}
  if(typeof activityMap!=='object'||activityMap===null||Array.isArray(activityMap))throw Error('动作映射无效')
  return {statusUrl:localPath(cfg.statusPath??'/api/status',base),entryUrl:localPath(cfg.entryPath??'/',base),keyFile,activityMap}
}
async function readYard(file,signal){
  const source=await readSource(file,signal)
  const headers={}
  if(source.keyFile){
    const key=(await readFile(source.keyFile,{encoding:'utf8',signal})).trim()
    if(!key||/[\r\n]/.test(key))throw Error('密钥不可用')
    headers.Authorization='Bearer '+key
  }
  const res=await fetch(source.statusUrl,{headers,signal,redirect:'error',cache:'no-store'})
  if(!res.ok){await res.body?.cancel();throw Error('院子状态不可用')}
  const data=await res.json()
  if(data?.online!==true||!data.state||typeof data.state!=='object'||Array.isArray(data.state))throw Error('院子尚未上线')
  return {state:data.state,source}
}

// 一次只执行一轮。窗口关闭会取消请求和计时器，正在返回的旧结果也会被丢弃。
function startPolling({read,onState,onOffline=()=>{},log=console.info,schedule=setTimeout,unschedule=clearTimeout,now=Date.now}){
  const retries=[10000,30000,60000]
  let stopped=false,timer,active,failures=0,previousWarn=-Infinity,previousRecovery=-Infinity
  async function tick(){
    if(stopped)return
    active=new AbortController()
    const signal=AbortSignal.any([active.signal,AbortSignal.timeout(1500)])
    let delay=4000
    try{
      const value=await read(signal)
      if(stopped)return
      signal.throwIfAborted()
      await onState(value)
      if(stopped)return
      if(failures&&now()-previousRecovery>=300000){previousRecovery=now();log('院子同步已恢复，轮询间隔 4 秒。')}
      failures=0
    }catch{
      if(stopped)return
      failures=Math.min(failures+1,retries.length)
      delay=retries[failures-1]
      if(now()-previousWarn>=300000){previousWarn=now();log('院子同步暂不可用，已延长重试间隔。')}
      try{await onOffline()}catch{}
    }finally{
      active=null
      if(!stopped){timer=schedule(tick,delay);timer?.unref?.()}
    }
  }
  timer=schedule(tick,0)
  timer?.unref?.()
  return ()=>{stopped=true;unschedule(timer);active?.abort()}
}
module.exports={runtimeFile,readSource,readYard,startPolling}

