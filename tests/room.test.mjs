import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,randomBytes} from 'node:crypto'
import {createServer} from 'node:http'
import {attach} from '../bridge/index.mjs'
import {createDemo} from '../sample/demo.mjs'
const input=(epoch,origin='desk')=>({id:randomUUID(),created:Date.now(),text:'今天给花浇水了吗？',origin,epoch})
test('院子、私聊和桌面共用本地状态，重复输入只作答一次',async()=>{
 const demo=createDemo(),s=demo.state();demo.act('water')
 const a=input(s.epoch),[r,retry]=await Promise.all([demo.send(a),demo.send(a)])
 assert.equal(r.id,retry.id);assert.equal(s.inputs,1);assert.equal(s.turns,1);assert.equal(s.desk,1)
 assert.match(s.last.text,/浇过/);await demo.send(input(s.epoch,'qq'));assert.equal(s.last.turn,2)
 demo.night(true);demo.act('sleep');assert.equal(s.turns,2)
 await assert.rejects(demo.send({...input(s.epoch),created:0}));await assert.rejects(demo.send(input(randomUUID())))
})
async function listen(server){await new Promise(r=>server.listen(0,'127.0.0.1',r));return server.address().port}
async function close(server){await new Promise(r=>server.close(r))}
test('DSH 插件只认一条会话，单次模型提交，最终回话只交给桌面一次',async()=>{
 const session={id:'onebot-private-example'},hooks=new Map(),posts=[],submitted=[]
 const agent={session,status:'idle',inbox:{hasPending:false},model:{current:()=>({provider:'deepseek-account'})},
   followup:async m=>{submitted.push(m)},cancel:()=>{}}
 const renderer=createServer(async(req,res)=>{let s='';for await(const c of req)s+=c;posts.push([req.url,JSON.parse(s)]);res.end('{"ok":true}')})
 const sink=await listen(renderer),reserve=createServer(),port=await listen(reserve);await close(reserve)
 let provider
 const ctx={agents:{get:id=>id===session.id?agent:null},webServer:{port:sink},on:(k,fn)=>hooks.set(k,fn),effect:()=>{},
   deepseekLlmApiExtensions:{register:(_,v)=>{provider=v;return ()=>{}}}}
 const token=randomBytes(32).toString('hex'),cfg={sessionId:session.id,petId:'sprout',port,token}
 const stop=await attach(ctx,cfg)
 const call=async(p,body,headers={})=>{const r=await fetch('http://127.0.0.1:'+port+p,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...headers},body:body?JSON.stringify(body):undefined});return [r.status,await r.json()]}
 const emit=(type,turn,rest={},subject=session)=>hooks.get('session/event')(subject,{type,data:{turn,...rest}})
 const mark=(turn,msg)=>hooks.get('agent/inbox/claimed')({agent,message:msg,turn})
 const message=text=>({message:{content:[{type:'text',text}]}})
 try{
  await assert.rejects(attach(ctx,cfg));assert.equal((await call('/state',null,{Authorization:''}))[0],403)
  assert.equal((await call('/state',null,{Origin:'null'}))[0],403)
  const info=(await call('/state'))[1];assert.ok(info.ready)
  const m=input(info.epoch);await Promise.all([call('/in',m),call('/in',m)])
  assert.equal(submitted.length,1);assert.equal((await call('/in',input(info.epoch)))[0],409)
  mark(1,submitted[0]);const req={sessionId:session.id}
  const limit=provider.prepare(req);assert.equal(limit.value.type,'none');limit.accept()
  const opts={sessionId:session.id,messages:submitted,provider:'deepseek-account'}
  const stream=hooks.get('llm/stream')(opts,async function*(){yield {type:'text-delta',text:'收到'}})
  for await(const chunk of stream)assert.equal(chunk.text,'收到')
  emit('assistant/message',1,message('不要展示'),{id:'other'})
  emit('assistant/message',1,message('只答一遍'));emit('turn/end',1,{reason:{kind:'completed'}});emit('turn/end',1,{reason:{kind:'completed'}})
  for(let n=0;n<35&&(await call('/state'))[1].desk<1;n++)await new Promise(r=>setTimeout(r,15))
  assert.equal(posts.length,1);assert.equal(posts[0][1].text,'只答一遍');assert.match(posts[0][0],/broadcast/)
  assert.equal((await call('/in',m))[1].status,'done')
  mark(2,{source:{kind:'plugin:dsh-onebot'}});emit('assistant/message',2,message('私聊原回话'));emit('turn/end',2,{reason:{kind:'completed'}})
  mark(2,{source:{kind:'plugin:dsh-onebot'}});emit('turn/end',2,{reason:{kind:'completed'}})
  mark(3,{source:{kind:'plugin:dsh-onebot'}});emit('assistant/message',3,message('取消'));emit('turn/end',3,{reason:{kind:'cancelled'}})
  await call('/activity',{name:'water'});assert.equal(submitted.length,1)
  const final=(await call('/state'))[1];assert.equal(final.turns,2);assert.equal(final.last.text,'私聊原回话')
  assert.equal(posts.filter(([url])=>url.includes('broadcast')).length,2)
  assert.equal(posts.filter(([url])=>url.includes('/anim')).length,1)
  const extra=input(info.epoch);await call('/in',extra);mark(4,submitted.at(-1))
  provider.prepare(req).accept();assert.throws(()=>provider.prepare(req))
  emit('assistant/message',4,message('额外请求不发布'));emit('turn/end',4,{reason:{kind:'completed'}})
  assert.equal((await call('/in',extra))[1].status,'failed');assert.equal((await call('/state'))[1].turns,2)
 }finally{stop();await close(renderer)}
})

