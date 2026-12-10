(()=>{
const api=async b=>{const r=await fetch('/api/images',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok)throw new Error(d.error||'Image search is unavailable.');return d};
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

function decorate(){
  document.querySelectorAll('img[src*="#wc="]:not([data-wc])').forEach(i=>{i.dataset.wc=1;
    try{const c=JSON.parse(decodeURIComponent(i.getAttribute('src').split('#wc=')[1])),a=(u,t)=>/^https?:/.test(u)?`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`:esc(t);
      const d=document.createElement('details');d.className='wc';
      d.innerHTML=`<summary>${esc(c.by)}, ${esc(c.lic)}</summary>${a(c.page,(c.hide?'Source':c.title)+' (Wikimedia Commons)')}<br>${a(c.lu,c.lic)}`;
      (i.closest('button,.pw,.up')||i).after(d)}catch(e){}});
}
new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});

// Called by aiGenerate BEFORE the quiz opens. Picks images, and rewrites some questions to depend on them.
window.wikiImages=async function(quiz,topic,o={}){
  const stop=o.stop||(()=>AIG.cancel),prog=o.prog||(()=>{});
  const ok=q=>!q.img&&!q.imgLock&&!NX[q.ty]&&q.ty!='pin';
  const items=quiz.qs.map((q,i)=>ok(q)?{i,type:q.ty,question:String(q.q||aiTxt(q)).slice(0,300),answer:String(q.ans||(q.ty=='tf'||q.ty=='mc'?q.a[q.c]:'')||'').slice(0,80),options:q.ty=='mc'?q.a:undefined}:null).filter(Boolean);
  if(!items.length)return;
  try{prog(0,1,'Choosing which questions get pictures…');
    let plan;try{plan=await api({task:'plan',topic,items})}catch(e){if(stop())return;await new Promise(r=>setTimeout(r,2000));plan=await api({task:'plan',topic,items})}if(plan.mode=='none'||stop())return;
    const picks=(plan.picks||[]).slice(0,30),found=[],steps=picks.length*2||1;let n=0;
    for(const p of picks){if(stop())return;const it=items.find(x=>x.i===p.i);n++;prog(n,steps,'Finding pictures… '+n+' of '+picks.length);if(!it)continue;
      const visual=!!(p.visual&&p.question&&['mc','tf','typ','sld'].includes(it.type));
      try{const d=await api({task:'search',query:p.query});if(d.results.length)found.push({...it,visual,rewrite:visual?String(p.question).slice(0,300):'',res:d.results.slice(0,visual?3:6)})}catch(e){}}
    for(let k=0;k<found.length;k+=4){if(stop())return;const part=found.slice(k,k+4);prog(picks.length+k*picks.length/found.length,steps,'Checking pictures…');
      try{const d=await api({task:'pick',items:part.map(f=>({i:f.i,visual:f.visual,question:f.rewrite||f.question,answer:f.answer,options:f.res.map((r,n)=>({n,title:r.title,description:r.description.slice(0,120),thumb:f.visual?small(r.thumb):undefined}))}))});
        await Promise.all((d.choices||[]).map(async c=>{const f=part.find(x=>x.i===c.i),r=f&&f.res[c.n],q=f&&quiz.qs[f.i];if(!r||!ok(q))return;
          const loaded=await new Promise(done=>{const im=new Image();im.onload=()=>done(true);im.onerror=()=>done(false);setTimeout(()=>done(false),10000);im.src=r.thumb});
          if(!loaded||stop())return;attach(q,r,f.visual);if(f.visual)q.q=f.rewrite}))}
      catch(e){for(const f of part){const q=quiz.qs[f.i];if(f.visual||!ok(q)||stop())continue;attach(q,f.res[0])}}}
  }catch(e){setTimeout(()=>aiToast('Quiz is ready, but images could not be added: '+e.message),9500)}
};
})();
