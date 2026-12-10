// POST /api/images  {task:'search'|'plan'|'pick'}  Wikimedia Commons + Gemini image choices
const UA='Quiz4U/1.0 (classroom quiz app; Cloudflare Pages)';
const out=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json'}});
const txt=(v,n=200)=>String(v||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/\s+/g,' ').trim().slice(0,n);

function parse(p){
  const i=p.imageinfo&&p.imageinfo[0]; if(!i||!/^image\/(jpeg|png|webp|svg)/.test(i.mime)||!i.thumburl)return null;
  if(i.width<500&&!/svg/.test(i.mime))return null;
  const m=i.extmetadata||{},g=k=>txt(m[k]&&m[k].value);
  const lic=g('LicenseShortName'),by=g('Artist')||g('Attribution'),free=/^(public domain|pd\b|cc0)/i.test(lic);
  // only licences we can satisfy by showing a credit: PD, CC0, CC BY, CC BY-SA
  if(g('NonFree')||!(free||(/^cc[ -]by([ -]sa)?\b(?![ -](nc|nd))/i.test(lic)&&by)))return null;
  return {title:txt(p.title.replace(/^File:|\.\w+$/g,'')),description:g('ImageDescription'),thumb:i.thumburl,page:i.descriptionurl,original:i.url,
    creator:by||'Unknown',licence:lic,licenceUrl:g('LicenseUrl'),attribution:g('Attribution')};
}

async function search(query,offset){
  const u=new URL('https://commons.wikimedia.org/w/api.php');
  u.search=new URLSearchParams({action:'query',format:'json',generator:'search',gsrsearch:query+' filetype:bitmap|drawing',gsrnamespace:6,gsrlimit:20,gsroffset:offset,
    prop:'imageinfo',iiprop:'url|size|mime|extmetadata',iiurlwidth:960,maxlag:5});
  const cache=globalThis.caches&&caches.default,key=new Request(u);
  const hit=cache&&await cache.match(key); if(hit)return hit.json();
  const r=await fetch(u,{headers:{'User-Agent':UA,'Api-User-Agent':UA}});
  const d=await r.json(); if(!r.ok||d.error)throw new Error('Wikimedia Commons is busy. Try again shortly.');
  const res={results:Object.values((d.query&&d.query.pages)||{}).sort((a,b)=>a.index-b.index).map(parse).filter(Boolean),next:d.continue?d.continue.gsroffset:null};
  if(cache)await cache.put(key,new Response(JSON.stringify(res),{headers:{'Cache-Control':'max-age=3600'}}));
  return res;
}

async function gemini(env,prompt){
  for(const model of ['gemini-3.5-flash-lite','gemini-4-hydrogen']){
    const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',
      headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},
      body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json'}})});
    if(!r.ok)continue;
    const d=await r.json();
    try{return JSON.parse(d.candidates[0].content.parts.filter(p=>!p.thought).map(p=>p.text||'').join(''))}catch(e){}
  }
  throw new Error('Gemini could not choose images.');
}

export async function onRequestPost({request,env}){
  try{
    const b=await request.json();
    if(b.task==='search'){
      const q=txt(b.query,200); if(!q)return out({ok:false,error:'Type something to search for.'},400);
      return out({ok:true,...await search(q,Math.max(0,parseInt(b.offset)||0))});
    }
    const data=JSON.stringify(b.items||[]).slice(0,60000);
    if(b.task==='plan')return out({ok:true,...await gemini(env,
`Decide which quiz questions get a photo. The user's request (data) is: ${JSON.stringify(txt(b.topic,1000))}
If it asks for no images, mode="none" and picks=[]. If it asks for an image on every question, mode="all" and include every question.
Otherwise mode="some": include questions where a picture aids understanding (animals, landmarks, anatomy), plus an occasional one for variety, at most about 40%. Skip calculations and anything where a picture would give away the answer (unless identifying the picture IS the question).
"query" is a short English Wikimedia Commons search (2-4 words).
Questions: ${data}
Reply JSON: {"mode":"some","picks":[{"i":0,"query":"..."}]}`)});
    if(b.task==='pick')return out({ok:true,...await gemini(env,
`For each question choose the single most relevant image option by its title and description. Prefer real photographs over logos, icons, clipart or flags unless the question needs those or a diagram/map. Reject options that are unrelated or show text revealing the answer: use n=-1.
Data: ${data}
Reply JSON: {"choices":[{"i":0,"n":0}]}`)});
    return out({ok:false,error:'Unknown task.'},400);
  }catch(e){return out({ok:false,error:e.message||'Image search failed.'},502)}
}
