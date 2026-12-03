import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import source from '../yard/source.cjs'
import {attach} from '../bridge/index.mjs'

function clock(){
  let at=0,next=null
  return {
    now:()=>at,
    schedule(fn,delay){assert.equal(next,null);next={fn,delay};return next},
    unschedule(){next=null},
    delay:()=>next?.delay,
    async advance(){const job=next;next=null;at+=job.delay;await job.fn()}
  }
}
test('页面关闭逐档退避，恢复四秒，离线及抖动日志限流',async()=>{
  const timer=clock(),logs=[]
  let online=false,parallel=0,updates=0,fallback=0
  const stop=source.startPolling({...timer,read:async()=>{assert.equal(parallel++,0);await Promise.resolve();parallel--;if(!online)throw Error('offline');return 'water'},
    onState:()=>{updates++},onOffline:()=>{fallback++},log:m=>logs.push(m)})
  for(const expected of [0,10000,30000,60000,60000]){assert.equal(timer.delay(),expected);await timer.advance()}
  assert.equal(fallback,5);assert.equal(logs.length,1)
  online=true;await timer.advance();assert.equal(timer.delay(),4000);assert.equal(logs.length,2)
  await timer.advance();assert.equal(updates,2)
  online=false;await timer.advance();assert.equal(timer.delay(),10000)
  online=true;await timer.advance();assert.equal(timer.delay(),4000);assert.equal(logs.length,2)
  stop();assert.equal(timer.delay(),undefined)
})
test('中途关闭只取消本轮，不投递旧结果或留下计时器',async()=>{
  const timer=clock();let unblock,sig,calls=0
  const stop=source.startPolling({...timer,read:signal=>{sig=signal;return new Promise(r=>{unblock=r})},onState:()=>{calls++},onOffline:()=>{calls++}})
  const busy=timer.advance();assert.equal(timer.delay(),undefined)
  stop();assert.ok(sig.aborted);unblock({});await busy;assert.equal(calls,0);assert.equal(timer.delay(),undefined)
})
test('热切换服务、入口和相对密钥，拒绝跨主机跳转，处理关页和超时',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'yard-source-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const cfg=join(dir,'garden.json'),credentials=[randomUUID(),randomUUID()]
  let mode='up',hits=0
  const servers=[]
  for(const i of [0,1]){
    const server=createServer((req,res)=>{
      if(req.url!=='/activity/status'||req.headers.authorization!=='Bearer '+credentials[i]){res.writeHead(403);res.end();return}
      hits++
      if(mode==='hang')return
      if(mode==='broken'){res.end('{');return}
      if(mode==='redirect'){res.writeHead(302,{Location:'/elsewhere'});res.end();return}
      res.end(JSON.stringify({online:mode==='up',state:{activity:'water'}}))
    })
    await new Promise(r=>server.listen(0,'127.0.0.1',r));servers.push(server)
    t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r))})
  }
  for(const i of [0,1]){
    const key='local-'+i+'.key',entry=i?'/next/main.html':'/garden.html'
    await writeFile(join(dir,key),credentials[i])
    const baseUrl='http://127.0.0.1:'+servers[i].address().port
    await writeFile(cfg,JSON.stringify({baseUrl,entryPath:entry,statusPath:'/activity/status',keyFile:key}))
    const live=await source.readYard(cfg,AbortSignal.timeout(1500));assert.equal(live.state.activity,'water')
    assert.equal(live.source.entryUrl,baseUrl+entry)
  }
  mode='down';await assert.rejects(source.readYard(cfg,AbortSignal.timeout(1500)))
  mode='hang';await assert.rejects(source.readYard(cfg,AbortSignal.timeout(50)))
  mode='redirect';await assert.rejects(source.readYard(cfg,AbortSignal.timeout(1500)))
  mode='broken';await assert.rejects(source.readYard(cfg,AbortSignal.timeout(1500)))
  await writeFile(join(dir,'local-1.key'),randomUUID());await assert.rejects(source.readYard(cfg,AbortSignal.timeout(1500)))
  await rm(join(dir,'local-1.key'));await assert.rejects(source.readYard(cfg,AbortSignal.timeout(1500)))
  await writeFile(join(dir,'local-1.key'),credentials[1])
  mode='up';assert.equal((await source.readYard(cfg,AbortSignal.timeout(1500))).state.activity,'water')
  const seen=hits
  for(const obj of [{baseUrl:'https://example.invalid'},{baseUrl:'http://localhost',entryPath:'//other.invalid/p'}]){
    await writeFile(cfg,JSON.stringify(obj));await assert.rejects(source.readYard(cfg,AbortSignal.timeout(1500)))
  }
  assert.equal(hits,seen)
})
test('真实插件入口用配置跟随院子，打开时重读入口，不产生对话回合',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'yard-bridge-'))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  async function listen(handler){
    const server=createServer(handler)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    return server
  }
  const seen=[]
  let activity='浇水',reads=0
  const sink=await listen(async(req,res)=>{
    if(req.url.startsWith('/anim-state')){reads++;res.end(JSON.stringify({online:true,state:{activity}}));return}
    let body='';for await(const chunk of req)body+=chunk
    seen.push([req.url,JSON.parse(body)]);res.writeHead(503);res.end('{"ok":false}')
  })
  t.after(()=>{sink.closeAllConnections();return new Promise(r=>sink.close(r))})
  const reservation=await listen(),port=reservation.address().port
  await new Promise(r=>reservation.close(r))
  const baseUrl='http://127.0.0.1:'+sink.address().port,file=join(folder,'settings.json'),token=randomUUID()
  const config={baseUrl,statusPath:'/anim-state',entryPath:'/first.html',activityMap:{浇水:'water'}}
  await writeFile(file,JSON.stringify(config))
  const prev=process.env.ONE_ROOM_YARD_CONFIG
  process.env.ONE_ROOM_YARD_CONFIG=file
  t.after(()=>{if(prev===undefined)delete process.env.ONE_ROOM_YARD_CONFIG;else process.env.ONE_ROOM_YARD_CONFIG=prev})
  const stop=await attach({agents:{get:()=>null},webServer:{port:sink.address().port},on(){},effect(){},
    deepseekLlmApiExtensions:{register(){return ()=>{}}}},{port,token,petId:'sprout',petApiPath:'/custom/pets/'})
  t.after(stop)
  const get=async path=>(await fetch('http://127.0.0.1:'+port+path,{headers:{Authorization:'Bearer '+token}})).json()
  for(let n=0;n<70&&!seen.length;n++)await new Promise(r=>setTimeout(r,20))
  assert.equal(seen.length,1);assert.equal(seen[0][0],'/custom/pets/anim?pet=sprout&surface=desktop');assert.equal(seen[0][1].name,'water')
  const state=await get('/state');assert.equal(state.turns,0);assert.equal(state.inputs,0);assert.equal(state.activity.name,'water')
  assert.deepEqual(await get('/yard-entry'),{url:baseUrl+'/first.html'})
  await writeFile(file,JSON.stringify({...config,entryPath:'/renamed.html'}))
  assert.deepEqual(await get('/yard-entry'),{url:baseUrl+'/renamed.html'})
  activity='sleep'
  const deadline=Date.now()+7000
  while((await get('/state')).activity.name!=='sleep' && Date.now()<deadline)await new Promise(r=>setTimeout(r,100))
  assert.equal((await get('/state')).activity.name,'sleep');assert.ok(reads>=2);assert.equal(seen.length,1)
})

