import {mkdir,writeFile,rename} from 'node:fs/promises'
import {dirname,relative,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {petAssets} from '../sample/pet-assets.mjs'
import {catalog} from '../sample/catalog.mjs'
const path=process.argv[2]
if(!path)throw Error('用法：npm run assets -- "已有 dsh-pet 的 assets 目录"')
const directory=resolve(path)
const stock=await catalog(await petAssets(directory))
const config=fileURLToPath(new URL('../.local/pet-assets.json',import.meta.url))
const dir=dirname(config)
await mkdir(dir,{recursive:true})
const temp=config+'.'+randomUUID()+'.tmp'
await writeFile(temp,JSON.stringify({directory:relative(dir,directory)||'.'},null,2)+'\n',{flag:'wx'})
await rename(temp,config)
console.log('已引用原素材：'+stock.names.clips.length+' 段动作、'+stock.names.memes.length+' 张表情。重启示例即可生效。')
