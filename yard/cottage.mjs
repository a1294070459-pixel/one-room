import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const root=new URL('./',import.meta.resolve('dsh-world-room/package.json'))
const layout=await import(new URL('js/places.js',root))
const at={stand:'room',idle:'room',walk:'lawn',sit:'desk',water:'garden',lie:'bed',sleep:'bed',happy:'blossom',tired:'sofa',wave:'room'}
for(const place of Object.values(at)){
  if(!Object.hasOwn(layout.PLACES,place))throw Error('当前小屋布局缺少地点 '+place)
}
export function snapshot(state){
  const activity=state.activity.name,place=at[activity]??'room'
  return {name:'大肥鱼',running:true,pose:activity,previewHour:state.night?22:12,
    life:{status:activity==='sleep'?'cold':'idle'},room:{life:{
      at:place,seed:20261118,generator:layout.GENERATOR,
      crop:state.watered||activity==='water'?{stage:'sprout',thirsty:false}:undefined
    }}}
}

// Only the renderer's web assets are addressable, never sibling package files.
export function roomFile(path){
  if(path==='/yard/')return new URL('index.html',root)
  const m=/^\/yard\/((?:js|her|vendor)\/(?:[\w.-]+\/)*[\w.-]+\.(?:js|png|webm))$/.exec(path)
  if(!m || m[1].split('/').some(s=>s==='.'||s==='..'))return null
  return new URL(m[1],root)
}

// Hook only the snapshot transport and demo clock. Geometry, routing, sprites,
// camera, lighting, and rendering stay in the installed upstream package.
export async function roomMain(){
  let code=(await readFile(fileURLToPath(new URL('js/main.js',root)),'utf8')).replaceAll('\r\n','\n')
  function replace(from,to){
    if(code.split(from).length!==2)throw Error('小屋接口有变化，请核对锁定的渲染包')
    code=code.replace(from,()=>to)
  }
  replace('const params =', "import {roomPoses} from '/room-poses.js';\nObject.assign(HER_ART.clips,"+JSON.stringify(Object.fromEntries(Object.keys(at).map(k=>['preset-'+k,'/media/'+k+'.webm'])))+");\nconst preset=roomPoses(PLACES,HER_ART.clips);\nconst params =")
  replace('live: { places: PLACES, route }','live: { places: preset.places, route }')
  replace("routine.live(state.life.at, state.her === 'work')","routine.live(state.life.at, preset.select(state.life.at, snapshot.pose))")
  replace('function showDaylight(timeZone, weather)', 'function showDaylight(timeZone, weather, hour)')
  replace('fixedHour ?? localHour', 'fixedHour ?? hour ?? localHour')
  replace("?? fixedWeather ?? 'sunny');","?? fixedWeather ?? 'sunny', snapshot.previewHour);")
  replace("fetch(SNAPSHOT_URL, { cache: 'no-store' })","fetch(SNAPSHOT_URL, { cache: 'no-store', signal: AbortSignal.timeout(1500) })")
  const start=code.indexOf('\nfollow();\nsetInterval(')
  const end=code.indexOf("\nif (params.has('focus'))",start)
  if(start<0||end<0)throw Error('小屋刷新入口有变化，请核对渲染包')
  return code.slice(0,start)+"\nimport {watchRoom} from '/room-refresh.js';\nwatchRoom(async()=>{await follow();return !faults.has('snapshot')});\n"+code.slice(end)
}
