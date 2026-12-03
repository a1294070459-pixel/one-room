const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const actions={stand:'站定',idle:'发呆',walk:'散步',sit:'读书',water:'浇水',lie:'躺下',sleep:'睡觉',happy:'开心',tired:'打哈欠',wave:'挥手'}
const surface=new URLSearchParams(location.search).get('surface')
if(['desk','qq'].includes(surface))document.body.dataset.surface=surface
let state,pose,origin='desk',share,previewMode='',pending=null,posting=false
const pet=$('#pet'),garden=$('#garden'),peek=$('#peek')
const changes=new BroadcastChannel('one-room-activity')
if(!surface)garden.src='/yard/'
let lastRevision,miniRoom
const note=t=>{$('#notice').textContent=t}
async function request(path,body){
 const r=await fetch('/api/'+path,{cache:'no-store',signal:body?undefined:AbortSignal.timeout(6500),method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined})
 const data=await r.json();if(!r.ok)throw Error(data.error||'服务未就绪');return data
}
function display(s){
 const revision=JSON.stringify([s.epoch,s.motion,s.night])
 if(lastRevision!==undefined&&revision!==lastRevision)changes.postMessage('refresh')
 lastRevision=revision
 state=s;const demo=s.mode==='demo'
 $('#mode').textContent=demo?'离线演示':s.ready?'原会话已连接':'等待原会话'
 $('#ask').disabled=!demo&&!s.ready
 $('#openYard').hidden=!s.followsYard
 $('#connection').textContent=demo?'共用一个演示会话 · 固定回复 · 模型调用 0':'投递至已有 DSH 会话'
 $('#qqTitle').textContent=demo?'QQ 私聊 · 模拟':'QQ 回话预览';$('#qqAsk').hidden=!demo
 $('#timeLabel').textContent=s.night?'夜间':'日间';$('#night').textContent=s.night?'切到日间':'切到夜间'
 $('#activity').textContent=s.activity.label
 for(const b of all('[data-act]'))b.setAttribute('aria-pressed',String(b.dataset.act===s.activity.name))
 if(pose!==s.activity.name){pose=s.activity.name;pet.src='media/'+pose+'.webm';pet.play().catch(()=>{})}
 if(s.last){
  $('#deskBubble').textContent=s.last.text;$('#qqReply').textContent=s.last.text
  $('#chatInput').textContent=s.last.prompt || (s.last.origin==='qq'?'来自私聊':'来自同一会话')
  $('#receipt').textContent='回合 '+s.last.turn+' · '+(demo?'两处显示同一条回复':'桌面已受理 '+s.desk+' 次')
 }
}
async function refresh(){display(await request('state'))}
async function act(name){await request('activity',{name});await refresh()}
const safe=fn=>async()=>{try{await fn()}catch(e){note(e.message)}}
for(const b of all('[data-act]'))b.onclick=safe(()=>act(b.dataset.act))
$('#touch').onclick=safe(()=>act('wave'))
$('#night').onclick=safe(async()=>{await request('night',{on:!state.night});await refresh()})
function openComposer(from){
 if(!state)return
 origin=from;$('#formTitle').textContent=from==='qq'?'从模拟私聊发问':'从桌面对大肥鱼说'
 $('#message').value=pending?.text??'';$('#composer').showModal();$('#message').focus()
}
$('#ask').onclick=()=>openComposer('desk');$('#qqAsk').onclick=()=>openComposer('qq')
$('#close').onclick=()=>$('#composer').close()
$('#form').onsubmit=async e=>{
 e.preventDefault();if(posting)return
 const text=$('#message').value.trim();if(!text)return
 if(!pending || pending.text!==text || pending.origin!==origin)pending={text,origin,id:crypto.randomUUID(),epoch:state.epoch,created:Date.now()}
 posting=true
 try{const receipt=await request('in',pending);if(['failed','unclaimed'].includes(receipt.status))throw Error('原请求未完成，请查看原会话')
   pending=null;$('#composer').close();note('');await refresh()
 }catch(err){note(err.message);$('#formTitle').textContent='投递未确认，可用原请求重试'}finally{posting=false}
}
function stopShare(){if(miniRoom){miniRoom.remove();miniRoom=null}if(share)share.srcObject?.getTracks().forEach(t=>t.stop());share=null;previewMode='';peek.hidden=true;$('#look').textContent='看院子';$('#screen').textContent='选窗口'}
function preview(){
 if(!previewMode)return
 if(share?.readyState>=2){peek.getContext('2d').drawImage(share,0,0,peek.width,peek.height);peek.hidden=false}
}
$('#look').onclick=()=>{const was=previewMode==='yard';stopShare();if(was)return
 previewMode='yard';$('#look').textContent='收起预览';miniRoom=document.createElement('iframe')
 miniRoom.title='小屋实时预览';miniRoom.className='miniRoom';miniRoom.src='/yard/';peek.after(miniRoom)
}
$('#screen').onclick=safe(async()=>{
 const was=previewMode==='screen';stopShare();if(was)return
 const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false})
 share=document.createElement('video');share.muted=true;share.srcObject=stream;await share.play()
 previewMode='screen';stream.getVideoTracks()[0].addEventListener('ended',stopShare,{once:true});$('#screen').textContent='停止共享';preview()
})
setInterval(preview,3000);addEventListener('pagehide',stopShare)
const steps=[['从已有会话进入','桌面输入只投递一次。私聊输入继续由原有 QQ 适配器接收。'],['同一个身份作答','消息进入已经绑定的会话。上下文和记忆由原宿主管理。'],['只分发最终文字','回合完成后，桌面领取气泡，QQ 由原适配器发送。重复的结束事件不会再投递。']]
function step(n){$('#stepTitle').textContent=steps[n][0];$('#stepText').textContent=steps[n][1];for(const b of all('[data-step]'))b.setAttribute('aria-pressed',String(+b.dataset.step===n))}
for(const b of all('[data-step]'))b.onclick=()=>step(+b.dataset.step)
step(0)
let built=false,playing=null
function showStill(v){if(Number.isFinite(v.duration))v.currentTime=v.duration*.45}
function stopClip(){
 if(playing){playing.pause();showStill(playing);playing=null}
}
async function library(){if(built)return;built=true
 let titles
 try{titles=(await request('materials')).titles}catch(e){built=false;note(e.message);return}
 for(const [name,label] of Object.entries(actions)){
 const b=document.createElement('button'),v=document.createElement('video'),s=document.createElement('strong'),code=document.createElement('code')
 v.muted=true;v.playsInline=true;v.loop=true;v.addEventListener('loadedmetadata',()=>{if(playing!==v)showStill(v)},{once:true});v.preload='auto';v.src='media/'+name+'.webm'
 s.textContent=titles?.[name]??label;code.textContent=name;s.append(code);b.append(v,s);b.dataset.clip=name
 b.onclick=safe(async()=>{
  if(playing!==v){stopClip();playing=v;v.currentTime=0;v.play().catch(()=>{})}
  await act(name);for(const el of all('[data-clip]'))el.setAttribute('aria-pressed',String(el===b));$('#frameInfo').textContent=label+' → '+titles[name]+'.webm'
 })
 $('#gallery').append(b)
 }$('#frameInfo').textContent='点选动作可同步到院子和桌面。'}
for(const b of all('[data-tab]'))b.onclick=()=>{
 const tab=b.dataset.tab
 for(const el of all('[data-tab]')){const on=el===b;el.setAttribute('aria-pressed',String(on));$('#'+el.dataset.tab).hidden=!on}
 if(tab==='library')library()
 if(tab!=='library'){stopClip();$('#stockVideo').pause()}
 if(tab!=='site')stopShare()
}
let serviceFailures=0
async function poll(){
 try{await refresh();if(serviceFailures)note('');serviceFailures=0}
 catch{serviceFailures=Math.min(serviceFailures+1,3);note('暂未连上本机服务。')}
 setTimeout(poll,[550,10000,30000,60000][serviceFailures])
}
poll()

let stockReady=false
$('#stock').ontoggle=safe(async()=>{
 if(!$('#stock').open){$('#stockVideo').pause();return}
 if(stockReady)return
 const data=await request('materials')
 for(const [id,names,media,route,ext] of [['#stockClips',data.clips,'#stockVideo','clips','webm'],['#stockMemes',data.memes,'#stockMeme','memes','png']]){
  const select=$(id)
  for(const title of names)select.add(new Option(title,title))
  select.onchange=()=>{$(media).src='/pet/'+route+'/'+encodeURIComponent(select.value+'.'+ext)}
  if(names.length)select.onchange()
 }
 stockReady=true
})
