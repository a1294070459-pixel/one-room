// The yard can change activities while the desktop renderer is unavailable.
export function poseDelivery(send,{schedule=setTimeout,unschedule=clearTimeout,now=Date.now,log=console.info}={}){
  const delays=[10000,30000,60000]
  let desired=null,delivered=null,timer=null,active=false,failures=0,retryAt=0
  let generation=0,lastWarning=-Infinity,closed=false
  function wake(){
    if(closed||active||timer!==null||desired===null||desired===delivered)return
    timer=schedule(async()=>{
      timer=null
      const pose=desired,revision=generation
      active=true
      try{
        await send(pose)
        if(revision===generation){delivered=pose;failures=0;retryAt=0}
      }catch{
        if(revision===generation){
          delivered=null
          retryAt=now()+delays[Math.min(failures,delays.length-1)]
          failures=Math.min(failures+1,delays.length)
          if(now()-lastWarning>=300000){lastWarning=now();log('桌宠动作送达未确认，将重试当前动作。')}
        }
      }finally{active=false;wake()}
    },Math.max(0,retryAt-now()))
    timer?.unref?.()
  }
  function clear(){
    generation++;desired=null;delivered=null
    if(timer!==null){unschedule(timer);timer=null}
  }
  return {
    set(pose){desired=pose;if(desired===delivered&&timer!==null){unschedule(timer);timer=null}wake()},
    clear,
    stop(){closed=true;clear()}
  }
}
