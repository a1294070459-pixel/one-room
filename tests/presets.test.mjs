import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {petAssets,clipTitles} from '../sample/pet-assets.mjs'
import {catalog} from '../sample/catalog.mjs'

test('全新配置优先读取项目 npm 预设，完整离线包可独立读取随包原片',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'one-room-preset-'))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  const clips=await petAssets('',pathToFileURL(join(folder,'absent.json')))
  let assets
  try{assets=new URL('./assets/',import.meta.resolve('dsh-pet/package.json'))}
  catch(e){
    if(e.code!=='ERR_MODULE_NOT_FOUND')throw e
    assets=new URL('../presets/dsh-pet/assets/',import.meta.url)
  }
  const raw=new URL('webm/'+clipTitles.water+'.webm',assets)
  assert.equal(clips.get('water').href,raw.href)
  assert.ok((await readFile(raw)).length>0)
  const stock=await catalog(clips)
  assert.ok(stock.names.clips.includes(clipTitles.wave))
  assert.ok(stock.names.memes.length>0)
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'))
  assert.ok(pkg.dependencies['dsh-world-room'] && pkg.dependencies['dsh-pet'])
})
