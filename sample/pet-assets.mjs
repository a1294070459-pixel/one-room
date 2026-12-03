import {readFile,stat} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {homedir} from 'node:os'

// Keys are shared activity IDs. Values are the original clip titles.
export const clipTitles=Object.freeze({
  stand:'待机呼吸休闲',idle:'东张西望',walk:'原地漂浮踏步',sit:'轻快记录',
  water:'原地蹲下玩玩具汽车',lie:'睡觉-开始',sleep:'睡觉-循环',
  happy:'点击回应-开心跃动',tired:'哈欠连天',wave:'点击回应-元气挥手'
})

export async function petAssets(directory=process.env.ONE_ROOM_PET_ASSETS,
  config=new URL('../.local/pet-assets.json',import.meta.url)){
  if(!directory){
    let raw
    try{raw=await readFile(config,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
    if(raw===undefined){
      let installed
      try{installed=fileURLToPath(new URL('./assets/',import.meta.resolve('dsh-pet/package.json')))}
      catch(e){if(e.code!=='ERR_MODULE_NOT_FOUND')throw e}
      const bundled=fileURLToPath(new URL('../presets/dsh-pet/assets/',import.meta.url))
      const home=process.env.DSH_HOME||resolve(homedir(),'.dsh')
      for(const dir of [installed,bundled,resolve(home,'profiles/desktop/node_modules/dsh-pet/assets')].filter(Boolean)){
        try{if((await stat(dir)).isDirectory()){directory=dir;break}}
        catch(e){if(e.code!=='ENOENT')throw e}
      }
      if(!directory)throw Error('请在联网的源码目录运行 npm install，或使用完整的离线预设包。')
    }else{
      const value=JSON.parse(raw.replace(/^\uFEFF/,'')).directory
      if(typeof value!=='string'||!value.trim())throw Error('请在本地素材配置中填写 directory')
      directory=resolve(dirname(fileURLToPath(config)),value)
    }
  }
  const files=new Map()
  for(const [name,title] of Object.entries(clipTitles)){
    const file=resolve(directory,'webm',title+'.webm')
    if(!(await stat(file)).isFile())throw Error('素材不是文件：'+title)
    files.set(name,pathToFileURL(file))
  }
  return files
}
