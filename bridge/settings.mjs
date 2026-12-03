import {readFile} from 'node:fs/promises'
export const localConfig=new URL('../.local/connection.json',import.meta.url)
export async function settings(){
  const cfg=JSON.parse(await readFile(localConfig,'utf8'))
  if(typeof cfg.sessionId!=='string' || !cfg.sessionId.startsWith('onebot-private-') || !/^[\w-]{1,64}$/.test(cfg.petId) ||
    !Number.isInteger(cfg.port) || cfg.port<1024 || cfg.port>65535 || !/^[a-f\d]{64}$/.test(cfg.token))
    throw Error('请重新核对本地连接配置')
  return cfg
}

