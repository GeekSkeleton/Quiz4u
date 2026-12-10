(()=>{
const api=async(b,ms=20000)=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);let r;try{r=await fetch('/api/images',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b),signal:c.signal})}catch(e){throw new Error(e.name=='AbortError'?'Image step timed out.':'No connection.')}finally{clearTimeout(t)}const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok)throw new Error(d.error||('Image service error '+r.status));return d};
const small=u=>u.replace('/960px-','/330px-');
function attach(q,r,hide){const c={hide:hide?1:0,by:r.attribution||r.creator,lic:r.licence,lu:r.licenceUrl,page:r.page,title:r.title};
  q.img=r.thumb+'#wc='+encodeURIComponent(JSON.stringify(c));q.imc={...c,src:q.img,original:r.original};q._had=1}
const css=document.createElement('style');css.textContent=`.wc{font-size:11px;opacity:.75;text-align:center;margin:2px 0 8px}.wc a{color:inherit}
#wm{position:fixed;inset:0;z-index:9999;background:#0009;display:flex;align-items:center;justify-content:center;padding:10px}
#wm>.card{width:min(720px,100%);max-height:90vh;max-height:90dvh;overflow:auto;margin:0}
#wg{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
#wg button{padding:4px;overflow:hidden;font-size:11px}#wg img{width:100%;height:100px;object-fit:cover;border-radius:8px;display:block}
#wp img{max-width:100%;max-height:35vh;display:block;margin:auto}`;document.head.append(css);

function picker(done){
  const m=document.createElement('div');m.id='wm';
  m.innerHTML=`<div class="card" role="dialog" aria-label="Wikipedia images"><div class="row sb"><h3>Wikipedia images</h3><button class="g" data-x>Close</button></div>
<form class="row"><input style="flex:1" placeholder="Search, e.g. Eiffel Tower"><button>Search</button></form><div id="wp"></div><p class="m" id="ws" aria-live="polite">Search Wikimedia Commons.</p><div id="wg"></div><button class="g" id="wl" hidden>Load more</button></div>`;
  document.body.append(m);
  const $=s=>m.querySelector(s),inp=$('input');let term='',next=0,run=0;
  async function load(more){const id=++run;if(!more){term=inp.value.trim();next=0;$('#wg').innerHTML='';$('#wp').innerHTML=''}if(!term)return;
    $('#ws').textContent='Searching…';$('#wl').hidden=true;
    try{const d=await api({task:'search',query:term,offset:next});if(id!=run)return;next=d.next;
      d.results.forEach(r=>{const b=document.createElement('button');b.type='button';b.className='g';
        b.innerHTML=`<img loading="lazy" src="${esc(small(r.thumb))}" alt=""><span>${esc(r.title.slice(0,50))}</span>`;
        b.querySelector('img').onerror=()=>b.remove();
        b.onclick=()=>{$('#wp').innerHTML=`<img src="${esc(r.thumb)}" alt=""><p><b>${esc(r.title)}</b><br>${esc(r.creator)}, ${esc(r.licence)}</p><button type="button">Use this image</button>`;
          $('#wp button').onclick=()=>{m.remove();done(r)};$('#wp').scrollIntoView()};
        $('#wg').append(b)});
      $('#ws').textContent=$('#wg').children.length?'':next!=null?'No usable images on this page. Load more.':'No images found. Try different words.';$('#wl').hidden=next==null}
    catch(e){if(id==run){$('#ws').textContent=e.message;$('#wl').hidden=!next}}}
  $('form').onsubmit=e=>{e.preventDefault();load()};$('#wl').onclick=()=>load(true);
  $('[data-x]').onclick=()=>m.remove();inp.focus();
}

// 🌐 button next to every 📷 (the camera button itself is unchanged)
window.wikiPick=(i,j)=>picker(r=>{
  if(i>=0&&j==null){const q=Q.qs[i];attach(q,r);q.imgLock=1}
  else{const t={};attach(t,r);sI(i,j,t.img)}
  R()});

const g=f=>{try{return f()}catch(e){return undefined}};   // read app globals safely
const link=(u,t)=>/^https?:/.test(u)?`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`:esc(t);
const cred=src=>{try{return JSON.parse(decodeURIComponent(String(src).split('#wc=')[1]))}catch(e){return null}};
// has the current game/practice run finished?
function ended(){const p=g(()=>V.p);
  return p=='game'&&g(()=>G.state)=='end'||p=='play'&&g(()=>S.done)||p=='ufo'&&g(()=>U.end)||p=='pks'&&g(()=>PS.end)}
function endQs(){const p=g(()=>V.p);return (p=='play'?g(()=>S.q.qs):p=='ufo'?g(()=>UP.qs):p=='pks'?g(()=>PQ.qs):null)||g(()=>G.qs)||g(()=>G.quiz.qs)||[]}

function decorate(){
  // credits under each picture: only in the editor, never while playing (they can give the answer away)
  if(g(()=>V.p)=='edit')document.querySelectorAll('img[src*="#wc="]:not([data-wc])').forEach(i=>{i.dataset.wc=1;const c=cred(i.getAttribute('src'));if(!c)return;
    const d=document.createElement('details');d.className='wc';
    d.innerHTML=`<summary>${esc(c.by)}, ${esc(c.lic)}</summary>${link(c.page,c.title+' (Wikimedia Commons)')}<br>${link(c.lu,c.lic)}`;
    (i.closest('button,.pw,.up')||i).after(d)});
  // all picture credits together once the quiz is over
  const app=document.getElementById('app');
  if(app&&ended()&&!document.getElementById('wcEnd')){
    const seen={},rows=[];
    endQs().forEach((q,n)=>(JSON.stringify(q).match(/https:\/\/upload\.wikimedia\.org[^"]*#wc=[^"]*/g)||[]).forEach(u=>{
      if(seen[u])return;seen[u]=1;const c=cred(u);if(c)rows.push(`<li>Question ${n+1}: ${link(c.page,c.title)}. ${esc(c.by)}, ${link(c.lu,c.lic)}, via Wikimedia Commons</li>`)}));
    if(rows.length){const d=document.createElement('details');d.id='wcEnd';d.className='card wc';d.style.textAlign='left';
      d.innerHTML=`<summary>📷 Picture credits (${rows.length})</summary><ul style="margin:6px 0;padding-left:18px">${rows.join('')}</ul>`;app.append(d)}}
}
new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});

// run f over list with n at a time (parallel, but not hammering Wikimedia)
const pool=async(list,n,f)=>{let k=0;await Promise.all(Array.from({length:Math.min(n,list.length)},async()=>{while(k<list.length){const j=k++;await f(list[j],j)}}))};
const loads=src=>new Promise(done=>{const im=new Image(),t=setTimeout(()=>done(false),8000);im.onload=()=>{clearTimeout(t);done(true)};im.onerror=()=>{clearTimeout(t);done(false)};im.src=src});
// shrink a Wikimedia thumbnail to a small JPEG in the browser (Wikimedia allows this via CORS), so the server does no heavy work
const toB64=src=>new Promise(done=>{const im=new Image(),t=setTimeout(()=>done(null),8000);im.crossOrigin='anonymous';
  im.onload=()=>{clearTimeout(t);try{const k=Math.min(1,256/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k));
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);done(c.toDataURL('image/jpeg',.7).split(',')[1])}catch(e){done(null)}};
  im.onerror=()=>{clearTimeout(t);done(null)};im.src=src});

// Called by aiGenerate BEFORE the quiz opens: 1 plan call, parallel searches, 1 pick call. Usually 10–25 s.
window.wikiImages=async function(quiz,topic,o={}){
  const t0=Date.now(),cancelled=()=>o.stop?o.stop():AIG.cancel,late=()=>cancelled()||Date.now()-t0>75000,prog=o.prog||(()=>{});
  const ok=q=>q&&!q.img&&!q.imgLock&&!NX[q.ty]&&q.ty!='pin';
  const items=quiz.qs.map((q,i)=>ok(q)?{i,type:q.ty,question:String(q.q||aiTxt(q)).slice(0,300),answer:String(q.ans||(q.ty=='tf'||q.ty=='mc'?q.a[q.c]:'')||'').slice(0,80),options:q.ty=='mc'?q.a:undefined}:null).filter(Boolean);
  if(!items.length)return;
  let why='',added=0,wanted=false;
  try{
    prog(1,4,'Choosing which questions get pictures…');
    const plan=await api({task:'plan',topic,items},45000);
    if(plan.mode=='none'||late())return;
    const picks=(plan.picks||[]).map(p=>({...p,i:+p.i})).filter(p=>p.query&&items.some(x=>x.i===p.i)).slice(0,30);
    if(!picks.length)return;wanted=true;
    prog(2,4,'Finding pictures…');
    const found=[];
    await pool(picks,6,async p=>{if(late())return;const it=items.find(x=>x.i===p.i),visual=!!(p.visual&&p.question&&['mc','tf','typ','sld'].includes(it.type));
      try{const d=await api({task:'search',query:String(p.query)},15000);if(d.results.length)found.push({...it,visual,rewrite:visual?String(p.question).slice(0,300):'',res:d.results.slice(0,visual?3:5)})}catch(e){why=e.message}});
    if(!found.length){why=why||'Wikimedia had no matching pictures.';throw 0}
    if(late())return;
    prog(3,4,'Checking pictures…');
    found.filter(f=>f.visual).slice(8).forEach(f=>f.visual=false);   // at most 8 picture-based questions
    await pool(found.filter(f=>f.visual).flatMap(f=>f.res),8,async r=>{r.b64=await toB64(small(r.thumb))});
    let choices=null;
    try{choices=(await api({task:'pick',items:found.map(f=>({i:f.i,visual:f.visual,question:f.rewrite||f.question,answer:f.answer,
      options:f.res.map((r,n)=>({n,title:r.title,description:(r.description||'').slice(0,120),img:f.visual&&r.b64||undefined}))}))},45000)).choices}catch(e){why=e.message}
    if(cancelled())return;
    prog(4,4,'Adding pictures…');
    const pickOf=f=>{const c=Array.isArray(choices)&&choices.find(c=>+c.i===f.i);if(c)return +c.n>=0?f.res[+c.n]:null;return f.visual?null:f.res[0]};
    await Promise.all(found.map(async f=>{const r=pickOf(f),q=quiz.qs[f.i];if(!r||!ok(q))return;
      if(!r.b64&&!await loads(r.thumb))return;if(cancelled())return;attach(q,r,f.visual);if(f.visual)q.q=f.rewrite;added++}));
    if(!added)why=why||'None of the found pictures fit.';
  }catch(e){if(e)why=e.message||why}
  if(wanted&&!added&&!cancelled())setTimeout(()=>aiToast('Quiz is ready, but no pictures were added: '+why),9500);
};
})();
