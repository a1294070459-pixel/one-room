import { randomUUID } from 'node:crypto'
import { activityFor } from '../yard/activity.mjs'

export function scene(mode) {
  const state = { mode, epoch:randomUUID(), activity:activityFor('idle'), motion:0,
    night:false, inputs:0, turns:0, desk:0, last:null, busy:false }
  return {
    state,
    act(name) { state.activity=activityFor(name); state.motion++ },
    finish(text,turn,origin) {
      state.turns++
      state.last={text,turn,origin}
      state.desk++
    }
  }
}
// 先保留请求编号，再执行任何异步工作。重启前的请求不能进入新实例。
export function inbox(state, submit, isBusy=()=>false) {
  const receipts=new Map()
  return async message=>{
    const {epoch,id,created,text,origin}=message || {}
    if (epoch!==state.epoch || !Number.isSafeInteger(created) || Math.abs(Date.now()-created)>120000 ||
        typeof id!=='string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
        typeof text!=='string' || !text.trim() || text.length>1800 || !['desk','qq'].includes(origin))
      throw Error('请求格式无效或已经过期')
    if(receipts.has(id))return receipts.get(id)
    for(const [key,item] of receipts)if(Date.now()-item.at>245000)receipts.delete(key)
    if(state.busy || isBusy() || receipts.size>=512)throw Error('会话忙，请稍后再试')
    const receipt={id,at:Date.now(),status:'accepted'}
    receipts.set(id,receipt);state.busy=true;state.inputs++
    try { await submit({...message,text:text.trim()},receipt) }
    catch(e){receipt.status='failed';state.busy=false;throw e}
    return receipt
  }
}

