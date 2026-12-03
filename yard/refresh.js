export function watchRoom(read){
  const channel=new BroadcastChannel('one-room-activity')
  let timer,busy=false,pending=false,closed=false,failures=0
  async function refresh(){
    if(closed||document.hidden)return
    if(busy){pending=true;return}
    clearTimeout(timer);busy=true
    try{failures=await read()?0:Math.min(failures+1,3)}
    catch{failures=Math.min(failures+1,3)}
    finally{
      busy=false
      const delay=pending&&!failures?0:[4000,10000,30000,60000][failures]
      pending=false
      if(!closed)timer=setTimeout(refresh,delay)
    }
  }
  channel.onmessage=()=>{if(!failures)refresh()}
  document.addEventListener('visibilitychange',refresh)
  addEventListener('pagehide',e=>{
    if(e.persisted)return
    closed=true;clearTimeout(timer);channel.close()
    document.removeEventListener('visibilitychange',refresh)
  },{once:true})
  addEventListener('pageshow',e=>{if(e.persisted)refresh()})
  refresh()
}
