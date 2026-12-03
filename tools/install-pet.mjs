import {readFile,writeFile,rename,mkdir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {petAssets} from '../sample/pet-assets.mjs'
import {settings} from '../bridge/settings.mjs'
import {randomUUID} from 'node:crypto'
const [pluginDir,petDir,flag]=process.argv.slice(2)
if(!pluginDir||!petDir)throw Error('用法：node tools/install-pet.mjs 插件目录 种类目录 [--apply]')
const pkg=JSON.parse(await readFile(join(pluginDir,'package.json'),'utf8'))
if(pkg.name!=='dsh-pet'||pkg.version!=='0.4.9')throw Error('只支持 dsh-pet 0.4.9')
const {petId}=await settings(), implementation=resolve(pluginDir,'lib','index.js')
const original=await readFile(implementation,'utf8'), q=JSON.stringify(petId)
const marker='// one-room guard '+petId
const methods=[
 ['const publishWhisper = async (petId, image, voiceTo, kind = "manual") => {','{ok:false,reason:"bad-request",message:"请使用原会话入口"}'],
 ['const publishSleepTalk = async (petId) => {','false'],
 ['const chatWithPet = async (petId, text, image) => {','{ok:false,reason:"bad-request",message:"请使用原会话入口"}']]
let guarded=original
for(const [entry,result] of methods){
 const guard=entry+'\n\t\t'+marker+'\n\t\tif(petId==='+q+')return '+result+';'
 if(guarded.includes(guard))continue
 if(guarded.split(entry).length!==2)throw Error('插件源码与模板不符')
 guarded=guarded.replace(entry,guard)
}
const species=JSON.parse(await readFile(new URL('../pet-template/preset-config.json',import.meta.url),'utf8'))
species.pets[0].id=petId
const dst=join(petDir,petId+'-config.json'),data=JSON.stringify(species,null,2)+'\n'
try{if(await readFile(dst,'utf8')!==data)throw Error('同名种类已存在，请选择一个未使用的种类标识')}catch(e){if(e.code!=='ENOENT')throw e}
const clips=await petAssets()
const rows=[]
for(const [n,clip] of clips){const bytes=await readFile(clip)
 const file=join(petDir,petId+'-animation',n+'.webm')
 try{if(!(await readFile(file)).equals(bytes))throw Error('已有同名动作，取消安装')}catch(e){if(e.code!=='ENOENT')throw e}
 rows.push([file,bytes])}
if(flag!=='--apply')console.log('预检通过。将为该种类关闭三条独立生成路径，并安装十个透明动作。')
else{
 if(guarded!==original){
 const backup=implementation+'.one-room-'+randomUUID()+'.bak'
 await writeFile(backup,original,{flag:'wx'})
 const temp=implementation+'.'+randomUUID()+'.tmp'
 await writeFile(temp,guarded,{flag:'wx'})
 if(await readFile(implementation,'utf8')!==original)throw Error('源码刚刚变化，请重做预检')
 await rename(temp,implementation)
 }
 await mkdir(join(petDir,petId+'-animation'),{recursive:true})
 async function add(file,bytes){try{await writeFile(file,bytes,{flag:'wx'})}catch(e){
   if(e.code!=='EEXIST'||!(await readFile(file)).equals(Buffer.from(bytes)))throw e}}
 for(const [f,b] of rows)await add(f,b)
 await add(dst,data);console.log('文件已安装。重载插件与桌宠后，从同窗桌面窗口输入。')
}

