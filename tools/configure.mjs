import {randomBytes} from 'node:crypto'
import {mkdir,writeFile} from 'node:fs/promises'
import {createInterface} from 'node:readline/promises'
import {stdin,stdout} from 'node:process'
import {localConfig} from '../bridge/settings.mjs'
const ask=createInterface({input:stdin,output:stdout})
try{
  const sessionId=(await ask.question('已有 QQ 私聊的 DSH 会话标识：')).trim()
  const petId=(await ask.question('桌宠种类标识 [one-room-pet]：')).trim() || 'one-room-pet'
  const port=Number((await ask.question('插件本机端口 [41863]：')).trim() || 41863)
  if(!sessionId.startsWith('onebot-private-') || !/^[\w-]{1,64}$/.test(petId) || !Number.isInteger(port) || port<1024 || port>65535)throw Error('需要已有私聊会话、有效的种类标识和本机端口')
  await mkdir(new URL('.',localConfig),{recursive:true,mode:0o700})
  const config={sessionId,petId,port,token:randomBytes(32).toString('hex')}
  if(process.argv.includes('--follow-yard'))config.followYard=true
  await writeFile(localConfig,JSON.stringify(config,null,2),{flag:'wx',mode:0o600})
  console.log('已写入 .local/connection.json。已有文件不会被覆盖。')
}finally{ask.close()}

