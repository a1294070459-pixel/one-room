import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {catalog} from './catalog.mjs'
import {petAssets,clipTitles} from './pet-assets.mjs'
import {roomFile,roomMain,snapshot} from '../yard/cottage.mjs'
import {createDemo} from './demo.mjs'
import {settings} from '../bridge/settings.mjs'
const live=process.argv.includes('--live'),cfg=live?await settings():null
const port=Number(process.env.PORT??4173)
const demo=live?null:createDemo()
const originals=await petAssets()
const stock=await catalog(originals)
const entryScript=Buffer.from(await roomMain())
const currentState=()=>live?remote('/state'):demo.state()
const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/room-refresh.js':'../yard/refresh.js','/room-poses.js':'../yard/room-poses.js'}
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',webm:'video/webm',png:'image/png',ttf:'font/ttf'}
async function remote(path,body){
  const res=await fetch('http://127.0.0.1:'+cfg.port+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(5500),
    headers:{Authorization:'Bearer '+cfg.token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
  const result=await res.json();if(!res.ok)throw Error(result.error);return result
}
const server=createServer(async(req,res)=>{
  const json=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
  const host=req.headers.host
  const allowed=['localhost:'+server.address().port,'127.0.0.1:'+server.address().port]
  if(!allowed.includes(host))return json(403,{error:'仅供本机使用'})
  const url=new URL(req.url,'http://'+host)
  try{
    if(req.method==='GET' && url.pathname==='/yard'){res.writeHead(302,{Location:'/yard/'});res.end();return}
    if(req.method==='GET' && url.pathname==='/console/snapshot')return json(200,snapshot(await currentState()))
    if(req.method==='GET' && url.pathname==='/api/materials')return json(200,{titles:clipTitles,...stock.names})
    if(req.method==='GET' && url.pathname==='/api/state')return json(200,await currentState())
    if(req.method==='GET' && url.pathname==='/yard/open' && live){
      const {url:entry}=await remote('/yard-entry')
      res.writeHead(302,{Location:entry,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end();return
    }
    if(req.method==='POST'){
      if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json')return json(403,{error:'请求来源无效'})
      let size=0;const chunks=[];for await(const b of req){size+=b.length;if(size>12000)return json(413,{error:'输入过长'});chunks.push(b)}
      const m=JSON.parse(Buffer.concat(chunks))
      if(url.pathname==='/api/in')return json(202,live?await remote('/in',m):await demo.send(m))
      if(url.pathname==='/api/activity'){if(live)await remote('/activity',m);else demo.act(m.name);return json(200,{ok:true})}
      if(url.pathname==='/api/night' && typeof m.on==='boolean'){if(live)await remote('/night',m);else demo.night(m.on);return json(200,{ok:true})}
      return json(404,{error:'未知操作'})
    }
    if(req.method!=='GET')return json(405,{error:'方法无效'})
    let file=Object.hasOwn(files,url.pathname)?new URL(files[url.pathname],import.meta.url):stock.files.get(url.pathname)??roomFile(url.pathname)
    if(/^\/media\/(stand|idle|walk|sit|water|lie|sleep|happy|tired|wave)\.webm$/.test(url.pathname))
      file=originals.get(url.pathname.slice(7,-5))
    if(!file)return json(404,{error:'未找到'})
    const dataFile=url.pathname==='/yard/js/main.js'?entryScript:await readFile(file)
    let data=dataFile
    const ext=file.pathname.split('.').at(-1)
    const headers={'Content-Type':types[ext],'X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}
    if(url.pathname==='/yard/')headers['Content-Security-Policy']="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'self'; base-uri 'none'"
    let status=200
    if(ext==='webm'){
      headers['Accept-Ranges']='bytes'
      const range=req.headers.range?.match(/^bytes=(\d*)-(\d*)$/)
      if(range && !req.headers['if-range']){
        const size=data.length
        const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]))
        const end=range[1] && range[2]?Math.min(size-1,Number(range[2])):size-1
        if(start>end || start>=size){res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return}
        headers['Content-Range']='bytes '+start+'-'+end+'/'+size
        data=data.subarray(start,end+1);status=206
      }
    }
    res.writeHead(status,{...headers,'Content-Length':data.length});res.end(data)
  }catch(e){if(e.code==='ENOENT')return json(404,{error:'未找到'});json(409,{error:live?'连接或投递未确认，请查看原会话。':e.message})}
})
server.listen(port,'127.0.0.1',()=>console.log('同窗已就绪  http://localhost:'+server.address().port+(process.argv.includes('--yard')?'/yard/':'/')))

