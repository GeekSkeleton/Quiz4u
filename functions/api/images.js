// POST /api/images  {task:'search'|'plan'|'pick'}  Wikimedia Commons + Gemini image choices
const UA='Quiz4U/1.0 (classroom quiz app; Cloudflare Pages)';
const out=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json'}});
const txt=(v,n=200)=>String(v||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/\s+/g,' ').trim().slice(0,n);

function parse(p){
  const i=p.imageinfo&&p.imageinfo[0]; if(!i||!/^image\/(jpeg|png|webp|svg)/.test(i.mime)||!i.thumburl)return null;
  if(i.width<500&&!/svg/.test(i.mime))return null;
  const m=i.extmetadata||{},g=k=>txt(m[k]&&m[k].value);
  const lic=g('LicenseShortName'),by=g('Artist')||g('Attribution'),free=/^(public domain|pd\b|cc0)/i.test(lic);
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

// ---- Gemini: auto-discovers working models, retries, never depends on one model name ----
let MODELS=null,MODELS_AT=0;const DEAD={};
async function models(env){
  if(MODELS&&Date.now()-MODELS_AT<3600e3)return MODELS;
  const pref=[...String(env.GEMINI_IMAGE_MODELS||'').split(','),'gemini-3.5-flash-lite','gemini-4-hydrogen'].map(x=>x.trim()).filter(Boolean);
  let found=[];
  try{const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',{headers:{'x-goog-api-key':env.GEMINI_API_KEY}});
    const d=await r.json();
    found=(d.models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes('generateContent'))
      .map(m=>m.name.replace(/^models\//,''))
      .filter(n=>/gemini/.test(n)&&/flash|pro/.test(n)&&!/image|tts|live|audio|embed|vision-only|robotics|computer/.test(n))
      .sort((a,b)=>score(b)-score(a));
  }catch(e){}
  MODELS=[...new Set([...pref,...found])].slice(0,8);MODELS_AT=Date.now();return MODELS;
}
// newer version first, flash before pro (faster, higher limits), stable before preview
function score(n){const v=parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/)||[])[1]||0);return v*100+(/flash/.test(n)?20:0)+(/lite/.test(n)?5:0)-(/preview|exp/.test(n)?10:0)}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function json(t){t=String(t||'').replace(/```(?:json)?/g,'').trim();try{return JSON.parse(t)}catch(e){}
  const i=t.indexOf('{'),j=t.lastIndexOf('}');if(i>=0&&j>i)try{return JSON.parse(t.slice(i,j+1))}catch(e){}return null}

async function gemini(env,prompt,extra=[],check=()=>true){
  if(!env.GEMINI_API_KEY)throw new Error('GEMINI_API_KEY is not set in Cloudflare.');
  let last='no model answered';
  for(const withImages of extra.length?[true,false]:[false]){
    for(const model of await models(env)){
      if(DEAD[model]&&Date.now()-DEAD[model]<600e3)continue;
      for(let attempt=0;attempt<3;attempt++){
        let r;try{r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',
          headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},
          body:JSON.stringify({contents:[{parts:[{text:prompt},...(withImages?extra:[])]}],generationConfig:{responseMimeType:'application/json',temperature:0.2}})})}
        catch(e){last=model+': network error';await wait(800);continue}
        if(r.status==404||r.status==403){DEAD[model]=Date.now();last=model+': not available ('+r.status+')';break}
        if(r.status==400){last=model+': rejected the request (400)';break}
        if(!r.ok){last=model+': busy ('+r.status+')';await wait(Math.min(8000,(+r.headers.get('Retry-After')||0)*1000||1000*2**attempt));continue}
        const d=await r.json().catch(()=>null),c=d&&d.candidates&&d.candidates[0];
        const o=c&&c.content&&json((c.content.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join(''));
        if(o&&check(o))return o;
        last=model+': unreadable answer'+(c&&c.finishReason?' ('+c.finishReason+')':'');
      }
    }
  }
  throw new Error('Gemini could not answer: '+last);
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
"query" is a short English Wikimedia Commons search (2-4 words) naming the exact subject.
Make several picks picture-based where it suits (types mc, tf, typ, sld only): set visual=true and give "question", a rewrite that relies on the picture instead of naming the subject (e.g. "Which country's flag is this?", "Which family of carnivores does the pictured animal belong to?"). The existing answer and options MUST stay exactly correct and the language unchanged. Other picks are visual=false (illustration only).
Questions: ${data}
Reply JSON: {"mode":"some","picks":[{"i":0,"query":"...","visual":false,"question":""}]}`,[],o=>o.mode=="none"||Array.isArray(o.picks))});
    if(b.task==='pick'){
      const seen=[];
      for(const it of (b.items||[]).slice(0,4))for(const o of it.options||[]){
        if(!it.visual||!String(o.thumb).startsWith('https://upload.wikimedia.org/'))continue;
        const r=await fetch(o.thumb,{headers:{'User-Agent':UA}});if(!r.ok)continue;
        const u=new Uint8Array(await r.arrayBuffer());let bin='';for(let k=0;k<u.length;k+=8192)bin+=String.fromCharCode(...u.subarray(k,k+8192));
        o.seen=true;seen.push({text:`Image for question ${it.i}, option ${o.n}:`},{inlineData:{mimeType:r.headers.get('Content-Type')||'image/jpeg',data:btoa(bin)}});
      }
      return out({ok:true,...await gemini(env,
`For each question choose the single best image option. Prefer real photographs unless a flag, diagram or map is needed. If visual=true, players must answer from the picture: look at the attached images and choose only one (with seen=true) that clearly shows the exact subject, keeps the given answer correct, and has no text or labels revealing it. If nothing qualifies use n=-1.
Data: ${JSON.stringify(b.items).slice(0,60000)}
Reply JSON: {"choices":[{"i":0,"n":0}]}`,seen,o=>Array.isArray(o.choices))});
    }
    return out({ok:false,error:'Unknown task.'},400);
  }catch(e){return out({ok:false,error:e.message||'Image search failed.'},502)}
}
