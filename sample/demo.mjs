import {scene,inbox} from '../bridge/state.mjs'
export function createDemo(){
  const room=scene('demo')
  let lastWater=false,turn=0
  const act=name=>{room.act(name);if(name==='water'){lastWater=true;room.state.watered=true}}
  const send=inbox(room.state,async(m,receipt)=>{
    const answer=/水|花|苗/.test(m.text)?(lastWater?'浇过了，窗下菜圃的那一畦。':'还没有。一起去给幼苗浇点水吧。'):
      /书|读/.test(m.text)?'我到书桌旁了，陪你读一会儿。':
      /睡|晚安/.test(m.text)?'晚安，给小屋留一盏灯。':
      '我在。这里和院子里，是同一个我。'
    room.finish(answer,++turn,m.origin);room.state.last.prompt=m.text;room.state.busy=false;receipt.status='done'
  })
  return {state:()=>room.state,act,send,night:on=>{room.state.night=on}}
}

