import {readdir} from 'node:fs/promises'

export async function catalog(clips){
  const base=new URL('../',clips.get('stand'))
  const files=new Map(),names={clips:[],memes:[]}
  for(const [group,folder,ext] of [['clips','webm','webm'],['memes','memes','png']]){
    const dir=new URL(folder+'/',base)
    for(const item of await readdir(dir,{withFileTypes:true})){
      if(!item.isFile()||!item.name.endsWith('.'+ext))continue
      const title=item.name.slice(0,-ext.length-1)
      const name=encodeURIComponent(item.name)
      names[group].push(title);files.set('/pet/'+group+'/'+name,new URL(name,dir))
    }
    names[group].sort((a,b)=>a.localeCompare(b,'zh-CN'))
  }
  for(const [route,path] of [['logo.png','logo.png'],['portrait.png','main-character.png'],['display.ttf','fonts/上首软糖体.ttf']]){
    files.set('/pet/'+route,new URL(path,base))
  }
  return {files,names}
}
