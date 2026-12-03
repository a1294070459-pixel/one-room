import {createServer} from 'node:http'
import {createHash,timingSafeEqual} from 'node:crypto'
import {poseDelivery} from './pose-delivery.mjs'
import {settings,localConfig} from './settings.mjs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import yard from '../yard/source.cjs'
import {actions} from '../yard/activity.mjs'
import {scene,inbox} from './state.mjs'
export const name='one-room'
export const inject=['agents','webServer','deepseekLlmApiExtensions','llm']
const origin='plugin:one-room'
const marker=Symbol.for('one-room.active')
const hash=s=>createHash('sha256').update(s).digest()

export async function apply(ctx) {
  const cfg=await settings()
  return attach(ctx,cfg)
}
export async function attach(ctx,cfg){
  if(globalThis[marker])throw Error('只注册一个入口')
  const room=scene('live'),state=room.state
  const sourceFile=cfg.yardSource?resolve(dirname(fileURLToPath(localConfig)),cfg.yardSource):undefined
  state.followsYard=cfg.followYard===true||Boolean(sourceFile||process.env.ONE_ROOM_YARD_CONFIG)
  let stopYard
  const prefix=cfg.petApiPath??'/dsh-pet-7340'
  if(typeof prefix!=='string'||!/^\/(?:[\w-]+\/)*[\w-]+\/?$/.test(prefix))throw Error('桌宠接口前缀无效')
  const delivery=poseDelivery(pose=>pet('anim',{name:pose}))
  const agent=()=>ctx.agents.get(cfg.sessionId)??ctx.agents.get('session-'+cfg.sessionId)
  const ours=a=>a?.session?.id===cfg.sessionId && a===agent()
  const supported=a=>['deepseek-account','deepseek-official'].includes(a?.model.current()?.provider)
  let active=null,observed=null,lastEnded=-1,closed=false
  const query='?pet='+encodeURIComponent(cfg.petId)+'&surface=desktop'
  async function pet(endpoint,body){
    const url=new URL(prefix.replace(/\/$/,'')+'/'+endpoint+query,'http://127.0.0.1:'+ctx.webServer.port)
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
      redirect:'error',signal:AbortSignal.timeout(3500),body:JSON.stringify(body)})
    if(!res.ok || !(await res.json()).ok)throw Error('桌宠未受理')
  }
  const send=inbox(state,async(m,receipt)=>{
    const a=agent()
    if(m.origin!=='desk' || !ours(a) || !supported(a) || a.status!=='idle' || a.inbox.hasPending)
      throw Error('已有私聊未就绪，或模型适配器不支持单次提交')
    const row={id:m.id,session:a.session,receipt,turn:null,attempts:0,streams:0,calls:0}
    active=row
    row.timer=setTimeout(()=>{
      if(active===row && row.turn===null){row.receipt.status='unclaimed';active=null;state.busy=false}
    },30000);row.timer.unref()
    try{await a.followup({id:m.id,role:'user',source:{kind:origin},content:[{type:'text',text:m.text}]})}
    catch(e){clearTimeout(row.timer);if(active===row)active=null;throw e}
  },()=>agent()?.status==='running')
  const limit=ctx.deepseekLlmApiExtensions.register('tool_choice',{prepare(req){
    if(!active || active.turn===null || req.sessionId!==cfg.sessionId)return
    const row=active
    if(row.attempts++>0){agent()?.cancel(Error('桌面回合只允许一次模型提交'),{keepInbox:true});throw Error('已提交')}
    return {value:{type:'none'},accept(){row.calls++}}
  }})
  ctx.on('agent/inbox/claimed',({agent:a,message,turn})=>{
    if(!ours(a) || !Number.isSafeInteger(turn) || turn<=lastEnded)return
    if(message.source?.kind===origin){
      if(active?.id!==message.id || active.session!==a.session)return
      active.turn=turn;clearTimeout(active.timer)
    }
    if(!observed || observed.turn!==turn)
      observed={turn,session:a.session,text:'',origin:message.source?.kind===origin?'desk':message.source?.kind==='plugin:dsh-onebot'?'qq':'dsh'}
  })
  ctx.on('agent/pre-step',(p,next)=>{
    const m=p.messages.find(x=>x.source?.kind===origin)
    if(m && (active?.id!==m.id || active.turn!==p.turn || active.session!==p.agent.session))
      return Promise.resolve({kind:'reject',reason:'过期的桌面输入'})
    return next()
  })
  ctx.on('agent/request-error',(p,next)=>active && active.session===p.agent.session && active.turn===p.turn?Promise.resolve(undefined):next())
  ctx.on('llm/stream',(opts,next)=>{
    if(!active || opts.sessionId!==cfg.sessionId || active.turn===null)return next()
    if(!['deepseek-account','deepseek-official'].includes(opts.provider) || !supported(agent()) || active.streams++ || !opts.messages?.some(m=>m.id===active.id))throw Error('桌面回合不能追加模型调用')
    return (async function*(){for await(const c of next()){
      if(c.type==='tool-call-delta' || c.blockType==='tool-call' || c.block?.type==='tool-call')throw Error('桌面回合只接收文字')
      yield c
    }})()
  })
  ctx.on('session/event',(session,event)=>{
    const data=event.data??{},row=observed
    if(!row || row.session!==session || row.turn!==data.turn)return
    if(event.type==='assistant/message'){
      const blocks=data.message?.content??[]
      row.text=data.interrupted || blocks.some(b=>b.type==='tool-call')?'':blocks.filter(b=>b.type==='text').map(b=>b.text).join('').trim()
    }
    if(event.type!=='turn/end')return
    observed=null;lastEnded=row.turn
    const input=active?.turn===row.turn?active:null
    if(input){active=null;state.busy=false}
    if(data.reason?.kind!=='completed' || !row.text || (input && (input.calls!==1 || input.attempts!==1 || input.streams!==1))){
      if(input)input.receipt.status='failed'
      return
    }
    // 官方 QQ 插件拥有它的发送权。本插件只交付桌宠气泡。
    state.last={text:row.text,turn:row.turn,origin:row.origin};state.turns++
    void pet('broadcast',{text:row.text,duration:12000,speak:false,anim:false}).then(()=>{
      state.desk++;if(input)input.receipt.status='done'
    },()=>{if(input)input.receipt.status='desktop-unconfirmed'})
  })
  const server=createServer({requestTimeout:6000,headersTimeout:5000},async(req,res)=>{
    const respond=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
    if(req.headers.host!=='127.0.0.1:'+cfg.port || req.headers.origin ||
      !timingSafeEqual(hash(req.headers.authorization??''),hash('Bearer '+cfg.token)))return respond(403,{error:'未授权'})
    try{
      if(req.method==='GET' && req.url==='/state')return respond(200,{...state,ready:ours(agent())&&supported(agent())})
      if(req.method==='GET' && req.url==='/yard-entry' && state.followsYard)
        return respond(200,{url:(await yard.readSource(sourceFile)).entryUrl})
      if(req.method!=='POST'||!['/in','/activity','/night'].includes(req.url))return respond(404,{error:'未知接口'})
      let bytes=0;const chunks=[]
      for await(const b of req){bytes+=b.length;if(bytes>12000)return respond(413,{error:'输入过长'});chunks.push(b)}
      const body=JSON.parse(Buffer.concat(chunks))
      if(req.url==='/in')return respond(202,await send(body))
      if(req.url==='/night'){if(typeof body.on!=='boolean')throw Error('模式无效');state.night=body.on}
      else {room.act(body.name);await pet('anim',{name:body.name})}
      respond(200,{ok:true})
    }catch(e){respond(409,{error:e.message==='桌宠未受理'?'院子状态已更新，桌宠送达未确认':'请求未受理，请检查绑定、输入和忙碌状态'})}
  })
  const dispose=()=>{
    if(closed)return;closed=true;stopYard?.();delivery.stop();server.close();server.closeAllConnections?.()
    clearTimeout(active?.timer)
    if(active?.turn!=null && active.session===agent()?.session)agent().cancel(Error('桌面桥已关闭'),{keepInbox:true})
    if(typeof limit==='function')limit()
    if(globalThis[marker]===dispose)delete globalThis[marker]
  }
  globalThis[marker]=dispose;ctx.on('dispose',dispose);ctx.effect(()=>dispose)
  try{await new Promise((ok,no)=>{server.once('error',no);server.listen(cfg.port,'127.0.0.1',ok)})}
  catch(e){dispose();throw e}
  if(state.followsYard)stopYard=yard.startPolling({
    read:signal=>yard.readYard(sourceFile,signal),
    onState({state:actor,source}){
      const label=actor.activity
      const pose=actor.sleepFrame?'sleep':Object.hasOwn(source.activityMap,label)?source.activityMap[label]:label
      if(!Object.hasOwn(actions,pose)){delivery.clear();return}
      if(state.activity.name!==pose)room.act(pose)
      delivery.set(pose)
    },
    onOffline:delivery.clear
  })
  return dispose
}

