import sharp from 'sharp';

// Only fixed public image hosts may be contacted; provider data is untrusted.
const HOSTS=new Set(['books.google.com','books.google.com.br','books.googleusercontent.com','covers.openlibrary.org','images.openlibrary.org','www.mundocristao.com.br']);
const allowed=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&HOSTS.has(u.hostname)&&!u.hash;}catch{return false;}};
const MAX_BYTES=2*1024*1024;

async function candidate(item,fetchImpl,timeoutMs){
  if(!allowed(item.url))return null;
  const controller=new AbortController();let timer;
  try {
    return await Promise.race([(async()=>{
      let url=item.url,response;
      for(let i=0;i<3;i++){
        if(!allowed(url))return null;
        response=await fetchImpl(url,{method:'GET',redirect:'manual',signal:controller.signal,headers:{accept:'image/jpeg,image/png,image/webp'}});
        if(response.status>=300&&response.status<400){const next=response.headers.get('location');await response.body?.cancel();if(!next)return null;url=new URL(next,url).href;continue;}
        break;
      }
      if(!response?.ok||response.status>=300||!/^image\/(jpeg|png|webp)(?:;|$)/i.test(response.headers.get('content-type')||'')){await response?.body?.cancel();return null;}
      const reader=response.body?.getReader();if(!reader)return null;const chunks=[];let size=0;
      try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
      const bytes=Buffer.concat(chunks),image=sharp(bytes,{limitInputPixels:12000000,failOn:'error',animated:false}),meta=await image.metadata();
      if(!['jpeg','png','webp'].includes(meta.format)||meta.width<30||meta.height<40||(meta.pages||1)!==1)return null;
      let output=await image.rotate().flatten({background:'#fff'}).resize({width:600,height:800,fit:'inside',withoutEnlargement:true}).jpeg({quality:65}).timeout({seconds:2}).toBuffer();
      if(output.length>60000)output=await sharp(output).resize({width:400,height:600,fit:'inside',withoutEnlargement:true}).jpeg({quality:55}).timeout({seconds:2}).toBuffer();
      if(output.length>60000)return null;
      return {url,source:item.source,photo:output.toString('base64')};
    })(),new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},timeoutMs);})]);
  }catch{return null;}finally{clearTimeout(timer);controller.abort();}
}

export async function resolveIsbnCover(covers,{fetchImpl=(...args)=>fetch(...args),timeoutMs=4000}={}){
  const valid=covers.filter(item=>allowed(item.url));
  const fallback=valid.find(item=>item.source==='Open Library Covers (ISBN)');
  const candidates=valid.filter(item=>item!==fallback).slice(0,7);
  if(fallback)candidates.push(fallback);
  // Parallel probes are bounded and priority remains deterministic.
  const results=await Promise.all(candidates.map(item=>candidate(item,fetchImpl,timeoutMs)));
  return results.find(Boolean)||null;
}