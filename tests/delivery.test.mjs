import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {poseDelivery} from '../bridge/pose-delivery.mjs'
import {petAssets,clipTitles} from '../sample/pet-assets.mjs'

function clock(){
  let at=0,job=null
  return {
    now:()=>at,
    schedule(run,ms){assert.equal(job,null);return job={run,ms}},
    unschedule(){job=null},
    delay:()=>job?.ms,
    async next(){const item=job;job=null;at+=item.ms;await item.run()}
  }
}

test('桌宠故障独立退避，恢复时只播最新动作，重复状态不重播',async()=>{
  const timer=clock(),seen=[],messages=[]
  let works=false
  const delivery=poseDelivery(async pose=>{seen.push(pose);if(!works)throw Error('offline')},
    {...timer,log:text=>messages.push(text)})
  delivery.set('water')
  for(const delay of [0,10000,30000,60000]){
    assert.equal(timer.delay(),delay);await timer.next()
    delivery.set('water')
  }
  delivery.set('sit');delivery.set('sleep')
  assert.equal(timer.delay(),60000);works=true;await timer.next()
  assert.deepEqual(seen,['water','water','water','water','sleep'])
  assert.equal(messages.length,1)
  delivery.set('sleep');assert.equal(timer.delay(),undefined)
  works=false;delivery.set('wave');await timer.next();assert.equal(timer.delay(),10000)
  delivery.clear();assert.equal(timer.delay(),undefined)
  delivery.stop();delivery.set('idle');assert.equal(timer.delay(),undefined)
})

test('院子离线后旧桌宠请求返回时，重连动作仍会重新送达',async()=>{
  const timer=clock()
  let finish,calls=0
  const delivery=poseDelivery(()=>{calls++;return new Promise(resolve=>{finish=resolve})},timer)
  delivery.set('water');const pending=timer.next()
  delivery.clear();delivery.set('water')
  assert.equal(timer.delay(),undefined)
  finish();await pending;assert.equal(timer.delay(),0)
  const pendingAgain=timer.next();delivery.stop();finish();await pendingAgain
  assert.equal(calls,2);assert.equal(timer.delay(),undefined)
})

test('本机素材相对配置路径可迁移，缺片报错，只映射清单中的文件',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'one-room-media-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const config=pathToFileURL(join(dir,'pet-assets.json'))
  await writeFile(config,JSON.stringify({directory:'assets'}))
  await assert.rejects(petAssets('',config),{code:'ENOENT'})
  const clips=join(dir,'assets','webm');await mkdir(clips,{recursive:true})
  for(const title of Object.values(clipTitles))await writeFile(join(clips,title+'.webm'),'fixture')
  await writeFile(join(clips,'private.txt'),'fixture')
  const files=await petAssets('',config)
  assert.equal(files.size,10);assert.ok(!files.has('private.txt'))
  assert.equal(files.get('water').href,pathToFileURL(join(clips,clipTitles.water+'.webm')).href)
})
