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
    prop:'imageinfo',iiprop:'url|size|mime|extmetadata',iiurlwidth:960});
  const cache=globalThis.caches&&caches.default,key=new Request(u);
  const hit=cache&&await cache.match(key); if(hit)return hit.json();
  const r=await fetch(u,{headers:{'User-Agent':UA,'Api-User-Agent':UA}});
  const d=await r.json(); if(!r.ok||d.error)throw new Error('Wikimedia Commons is busy. Try again shortly.');
  const res={results:Object.values((d.query&&d.query.pages)||{}).sort((a,b)=>a.index-b.index).map(parse).filter(Boolean),next:d.continue?d.continue.gsroffset:null};
  if(cache)await cache.put(key,new Response(JSON.stringify(res),{headers:{'Cache-Control':'max-age=3600'}}));
  return res;
}

// ---- Gemini: finds models your key can use, fastest first; each call has a hard time limit ----
let MODELS=null,MODELS_AT=0;const DEAD={};
function score(n){const v=parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/)||[])[1]||0);
  return v*100+(/lite/.test(n)?40:/flash/.test(n)?30:0)-(/pro/.test(n)?80:0)-(/preview|exp/.test(n)?10:0)}
async function models(env){
  if(MODELS&&Date.now()-MODELS_AT<3600e3)return MODELS;
  const pref=String(env.GEMINI_IMAGE_MODELS||'').split(',').map(x=>x.trim()).filter(Boolean);
  let found=[];
  try{const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',{headers:{'x-goog-api-key':env.GEMINI_API_KEY}});
    found=((await r.json()).models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes('generateContent')).map(m=>m.name.replace(/^models\//,''))
      .filter(n=>/^gemini/.test(n)&&/flash|pro/.test(n)&&!/image|tts|live|audio|embed|robotics|computer|thinking/.test(n)).sort((a,b)=>score(b)-score(a))}catch(e){}
  const list=[...new Set([...pref,...found,'gemini-3.5-flash-lite','gemini-4-hydrogen'])].slice(0,6);
  if(found.length){MODELS=list;MODELS_AT=Date.now()}
  return list;
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function json(t){t=String(t||'').replace(/```(?:json)?/g,'').trim();try{return JSON.parse(t)}catch(e){}
  const i=t.indexOf('{'),j=t.lastIndexOf('}');if(i>=0&&j>i)try{return JSON.parse(t.slice(i,j+1))}catch(e){}return null}

async function gemini(env,prompt,imgs,check){
  if(!env.GEMINI_API_KEY)throw new Error('GEMINI_API_KEY is not set in Cloudflare.');
  const end=Date.now()+38000;let last='no model answered';
  for(const withImg of imgs.length?[true,false]:[false])for(const model of await models(env)){
    if(DEAD[model]&&Date.now()-DEAD[model]<600e3)continue;
    for(let attempt=0;attempt<2;attempt++){
      const left=end-Date.now();if(left<3000)throw new Error('Gemini was too slow: '+last);
      const c=new AbortController(),t=setTimeout(()=>c.abort(),Math.min(20000,left));let r;
      try{r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',signal:c.signal,
        headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},
        body:JSON.stringify({contents:[{parts:[{text:prompt},...(withImg?imgs:[])]}],generationConfig:{responseMimeType:'application/json',temperature:0.2}})})}
      catch(e){last=model+': timed out';break}finally{clearTimeout(t)}
      if(r.status==404||r.status==403){DEAD[model]=Date.now();last=model+': not available';break}
      if(r.status==400){last=model+': rejected request';break}
      if(!r.ok){last=model+': busy ('+r.status+')';await wait(700);continue}
      const d=await r.json().catch(()=>null),cand=d&&d.candidates&&d.candidates[0];
      const o=cand&&cand.content&&json((cand.content.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join(''));
      if(o&&check(o))return o;
      last=model+': unreadable answer';
    }
  }
  throw new Error('Gemini could not answer ('+last+').');
}

export async function onRequestPost({request,env}){
  try{
    const b=await request.json();
    if(b.task==='search'){
      const q=txt(b.query,200); if(!q)return out({ok:false,error:'Type something to search for.'},400);
      return out({ok:true,...await search(q,Math.max(0,parseInt(b.offset)||0))});
    }
    if(b.task==='plan'){
      const o=await gemini(env,
`Decide which quiz questions get a photo. The user's request (data) is: ${JSON.stringify(txt(b.topic,1000))}
If it asks for no images, mode="none" and picks=[]. If it asks for an image on every question, mode="all" and include every question.
Otherwise mode="some": include questions where a picture aids understanding (animals, landmarks, anatomy, flags, art), plus an occasional one for variety, at most about 40%. Skip calculations and anything where a picture would give away the answer (unless identifying the picture IS the question).
"i" is the exact numeric i of the question. "query" is a short English Wikimedia Commons search (2-4 words) naming the exact subject, e.g. "Flag of Peru", "Red fox", "Eiffel Tower".
Make several picks picture-based where it suits (types mc, tf, typ, sld only): set visual=true and give "question", a rewrite that relies on the picture instead of naming the subject (e.g. "Which country's flag is this?", "Which family of carnivores does the pictured animal belong to?"). The existing answer and options MUST stay exactly correct and the language unchanged. Other picks are visual=false (illustration only).
Questions: ${JSON.stringify(b.items||[]).slice(0,40000)}
Reply JSON only: {"mode":"some","picks":[{"i":0,"query":"...","visual":false,"question":""}]}`,[],o=>o.mode=='none'||Array.isArray(o.picks));
      return out({ok:true,mode:o.mode,picks:(o.picks||[]).map(p=>({i:+p.i,query:txt(p.query,80),visual:!!p.visual,question:txt(p.question,300)}))});
    }
    if(b.task==='pick'){
      const imgs=[],items=(b.items||[]).slice(0,40).map(it=>({i:+it.i,visual:!!it.visual,question:txt(it.question,300),answer:txt(it.answer,80),
        options:(it.options||[]).slice(0,6).map(o=>{const r={n:+o.n,title:txt(o.title,100),description:txt(o.description,120)};
          if(it.visual&&typeof o.img=='string'&&o.img.length<150000&&/^[A-Za-z0-9+/=]+$/.test(o.img)){r.seen=true;
            imgs.push({text:`Image for question ${it.i}, option ${o.n}:`},{inlineData:{mimeType:'image/jpeg',data:o.img}})}
          return r})}));
      const o=await gemini(env,
`Choose the best image option for EVERY question below. Prefer real photographs unless a flag, diagram or map is needed.
If visual=false, choose by title/description: the option that best shows the subject.
If visual=true, players must answer from the picture alone: look at the attached images and choose an option with seen=true that clearly shows the exact subject, keeps the given answer correct, and has no visible text or labels that reveal the answer. If none qualifies use n=-1.
Data: ${JSON.stringify(items)}
Reply JSON only: {"choices":[{"i":0,"n":0}]}`,imgs,o=>Array.isArray(o.choices));
      return out({ok:true,choices:o.choices.map(c=>({i:+c.i,n:+c.n}))});
    }
    return out({ok:false,error:'Unknown task.'},400);
  }catch(e){return out({ok:false,error:e.message||'Image search failed.'},502)}
}
