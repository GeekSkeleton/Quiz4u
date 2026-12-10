(()=>{
const api=async b=>{const r=await fetch('/api/images',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok)throw new Error(d.error||'Image search is unavailable.');return d};
const small=u=>u.replace('/960px-','/330px-');
function attach(q,r){const c={by:r.attribution||r.creator,lic:r.licence,lu:r.licenceUrl,page:r.page,title:r.title};
  q.img=r.thumb+'#wc='+encodeURIComponent(JSON.stringify(c));q.imc={...c,src:q.img,original:r.original};q._had=1}
const css=document.createElement('style');css.textContent=`.wc{font-size:11px;opacity:.75;text-align:center;margin:2px 0 8px}.wc a{color:inherit}
#wm{position:fixed;inset:0;z-index:9999;background:#0009;display:flex;align-items:center;justify-content:center;padding:10px}
#wm>.card{width:min(720px,100%);max-height:90vh;max-height:90dvh;overflow:auto;margin:0}
#wg{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
#wg button{padding:4px;overflow:hidden;font-size:11px}#wg img{width:100%;height:100px;object-fit:cover;border-radius:8px;display:block}
#wp img{max-width:100%;max-height:35vh;display:block;margin:auto}`;document.head.append(css);

function picker(q){
  const m=document.createElement('div');m.id='wm';
  m.innerHTML=`<div class="card" role="dialog" aria-label="Image search"><div class="row sb"><h3>Add image</h3><button class="g" data-x>Close</button></div>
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
          $('#wp button').onclick=()=>{attach(q,r);q.imgLock=1;m.remove();R()};$('#wp').scrollIntoView()};
        $('#wg').append(b)});
      $('#ws').textContent=$('#wg').children.length?'':next!=null?'No usable images on this page. Load more.':'No images found. Try different words.';$('#wl').hidden=next==null}
    catch(e){if(id==run){$('#ws').textContent=e.message;$('#wl').hidden=!next}}}
  $('form').onsubmit=e=>{e.preventDefault();load()};$('#wl').onclick=()=>load(true);
  $('[data-x]').onclick=()=>m.remove();inp.focus();
}

function decorate(){
  document.querySelectorAll('.card>.row>b').forEach(b=>{const n=/^Question (\d+)$/.exec(b.textContent),row=b.parentNode;
    if(!n||typeof Q!='object'||!Q||!Q.qs)return;const q=Q.qs[n[1]-1];if(!q||NX[q.ty]||q.ty=='pin')return;
    if(q.img)q._had=1;else if(q._had)q.imgLock=1;
    if(q.imc&&q.imc.src!==q.img)delete q.imc;
    if(row.nextElementSibling&&row.nextElementSibling.dataset.wbar)return;
    const d=document.createElement('div');d.className='row';d.dataset.wbar=1;
    const btn=(t,c,f)=>{const x=document.createElement('button');x.type='button';x.className=c;x.textContent=t;x.onclick=f;d.append(x)};
    btn(q.img?'Replace image':'Add image','g',()=>picker(q));
    if(q.img)btn('Remove image','r',()=>{q.img='';delete q.imc;q.imgLock=1;R()});
    if(q.img){const p=document.createElement('img');p.src=q.img;p.alt='';p.style.cssText='max-height:90px;max-width:100%;border-radius:8px';d.prepend(p)}
    row.after(d)});
  document.querySelectorAll('img[src*="#wc="]:not([data-wc])').forEach(i=>{i.dataset.wc=1;
    try{const c=JSON.parse(decodeURIComponent(i.getAttribute('src').split('#wc=')[1])),a=(u,t)=>/^https?:/.test(u)?`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`:esc(t);
      const d=document.createElement('details');d.className='wc';
      d.innerHTML=`<summary>${esc(c.by)}, ${esc(c.lic)}</summary>${a(c.page,c.title+' (Wikimedia Commons)')}<br>${a(c.lu,c.lic)}`;
      (i.closest('button,.pw')||i).after(d)}catch(e){}});
}
new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});

let busy=false;
async function auto(quiz,topic){
  const ok=q=>!q.img&&!q.imgLock&&!NX[q.ty]&&q.ty!='pin';
  const items=quiz.qs.map((q,i)=>ok(q)?{i,question:String(q.q||aiTxt(q)).slice(0,200),answer:String(q.ans||(q.a&&q.a[q.c])||'').slice(0,80)}:null).filter(Boolean);
  if(!items.length)return;busy=true;
  try{const plan=await api({task:'plan',topic,items});if(plan.mode=='none')return;
    const found=[];aiToast('Finding images. Wait a moment before saving.');
    for(const p of plan.picks||[]){const it=items.find(x=>x.i===p.i);if(!it||!ok(quiz.qs[p.i]))continue;
      try{const d=await api({task:'search',query:p.query});if(d.results.length)found.push({...it,res:d.results.slice(0,6)})}catch(e){}}
    let n=0;
    for(let k=0;k<found.length;k+=10){const part=found.slice(k,k+10);
      const d=await api({task:'pick',items:part.map(f=>({i:f.i,question:f.question,answer:f.answer,options:f.res.map((r,j)=>({n:j,title:r.title,description:r.description.slice(0,120)}))}))});
      for(const c of d.choices||[]){const f=part.find(x=>x.i===c.i),r=f&&f.res[c.n],q=f&&quiz.qs[f.i];if(r&&ok(q)){attach(q,r);n++}}}
    if(Q===quiz&&document.querySelector('[data-wbar]'))R();
    aiToast(n?`Added ${n} image${n>1?'s':''}. Review them before saving.`:'No suitable images found.');
  }catch(e){aiToast('Quiz is ready, but images could not be added: '+e.message)}finally{busy=false}
}
const gen=aiGenerate;aiGenerate=async function(){const before=typeof Q=='object'?Q:null,topic=AIQ.topic;await gen.apply(this,arguments);if(typeof Q=='object'&&Q&&Q!==before)auto(Q,topic)};
const save=saveQ;saveQ=function(){if(busy&&!confirm('Images are still being added. Save without waiting?'))return;return save.apply(this,arguments)};
})();
