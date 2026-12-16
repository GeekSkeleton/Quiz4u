// Runs in front of /api/db: protects accounts and handles all Quizbucks on the server. db.js is unchanged.
const SKINS={"by":{"unc":["cow","chicken","sheep","pig","duck"],"rare":["goat","llama","rooster","bull"],"epic":["horse","donkey","tractor"],"myth":["turkey","babychic"],"leg":["goose","peacock"],"ext":["rainbowpeacock"]},"pt":{"unc":["p_o","p_fe","p_cu","p_li","p_n"],"rare":["p_he","p_ti","p_al","p_ag"],"epic":["p_si","p_w","p_hg"],"myth":["p_au","p_pt"],"leg":["p_ne","p_ur"],"ext":["p_rb"]},"se":{"unc":["s_pencil","s_eraser","s_notebook","s_pen","s_ruler"],"rare":["s_scissors","s_glue","s_sharp","s_bag"],"epic":["s_calc","s_comp","s_prot"],"myth":["s_crayon","s_globe"],"leg":["s_cap","s_bus"],"ext":["s_board"]},"ff":{"unc":["f_rice","f_nug","f_fries","f_sand","f_chips"],"rare":["f_hot","f_pop","f_hum","f_taco"],"epic":["f_pasta","f_chick","f_sushi"],"myth":["f_burg","f_shaw"],"leg":["f_pizza","f_steak"],"ext":["f_donut"]},"vg":{"unc":["v_apple","v_banana","v_orange","v_cuc","v_let"],"rare":["v_tom","v_grape","v_mush","v_corn"],"epic":["v_straw","v_water","v_brocc"],"myth":["v_avo","v_mango"],"leg":["v_pine","v_chili"],"ext":["v_eaten","v_gold"]},"gr":{"unc":["g_bot","g_straw","g_plate","g_bag","g_ball"],"rare":["g_trash","g_fish","g_sock","g_umb"],"epic":["g_can","g_flies","g_poop"],"myth":["g_boot","g_wheel"],"leg":["g_dump","g_truck"],"ext":["g_oscar"]},"my":{"unc":["m_snake","m_peg","m_mino","m_cyc","m_cer"],"rare":["m_sph","m_anu","m_hammer","m_tri"],"epic":["m_phx","m_grif","m_mum"],"myth":["m_zeus","m_hades"],"leg":["m_drag","m_kra"],"ext":["m_percy"]},"sp":{"unc":["x_astro","x_met","x_mars","x_venus","x_sat"],"rare":["x_alien","x_pluto","x_jup","x_stars"],"epic":["x_satn","x_nep","x_ufo"],"myth":["x_zorg","x_x17"],"leg":["x_milky","x_upp"],"ext":["x_bh"]},"vp":{"unc":["pixel","vg_tet","vg_am","vg_gh","vg_fg"],"rare":["vg_bl","vg_cr","vg_pm","vg_lu"],"epic":["vg_sk","vg_ma","vg_pr"],"myth":["vg_el","vg_cc"],"leg":["vg_rp","vg_hh"],"ext":["vg_cs"]},"au":{"ext":["au_opal"],"leg":["au_platy","au_devil"],"myth":["au_glider","au_croc"],"epic":["au_koala","au_roo","au_kiwi"],"rare":["au_wally","au_wombat","au_echidna","au_jelly"],"unc":["au_shep","au_numbat","au_dingo","au_joey","au_kooka","au_flag"]}};
const PRICE={by:20,pt:25,se:20,ff:25,vg:20,gr:25,my:30,sp:30,vp:30,au:25},ODDS={unc:75,rare:18,epic:5,myth:1.5,leg:.4,ext:.1};
const SELL={20:{unc:4,rare:8,epic:20,myth:50,leg:150,ext:500},25:{unc:5,rare:10,epic:25,myth:60,leg:185,ext:625},30:{unc:6,rare:12,epic:30,myth:75,leg:225,ext:750}};
const LOCKED=['qb','own','cnt','free','qd','dq','paid','lt','hash','salt','username'],CAP=500,MAX={g:130,i:40,s:130};
const out=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const no=(m,s=400)=>out({ok:false,error:m},s);
const read=(DB,p)=>DB.prepare('SELECT data,rev FROM docs WHERE path=?').bind(p).first();
const rnd=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
const find=id=>{for(const p in SKINS)for(const t in SKINS[p])if(SKINS[p][t].includes(id))return{p,t}};

async function wallet(DB,b){
  const path='accounts/'+b.acc,row=await read(DB,path);
  if(!row)return no('Account not found',404);
  const a=JSON.parse(row.data);
  if(!b.auth||b.auth!==a.hash)return no('Please log in again.',401);
  if(b.op==='login')return out({ok:true});
  const own=a.own||[],cnt=a.cnt||{},free=a.free||{};own.forEach(i=>cnt[i]=cnt[i]||1);
  let res={};
  if(b.act==='adopt'){ // one-time import of old skins; the first copy can't be sold
    if(!a.own)for(const i of (b.own||[]).filter(find)){if(!cnt[i]){own.push(i);cnt[i]=1;free[i]=1}}
  }else if(b.act==='earn'){
    const key=String(b.key||'').slice(0,80),kind=key[0],paid=a.paid||[],today=new Date().toISOString().slice(0,10);
    if(!MAX[kind]||paid.includes(key))return out({ok:true,got:0});
    if(Date.now()-(a.lt||0)<15000)return no('Too soon',429);
    if(kind!=='s'){
      const pin=String(b.pin);
      if(!await read(DB,'games/'+pin)||(b.pid!=='host'&&!await read(DB,'games/'+pin+'/players/'+b.pid)))return no('Game not found');
    }
    const had=a.qd===today?a.dq||0:0,got=Math.max(0,Math.min(Math.round(+b.n)||0,MAX[kind],CAP-had));
    Object.assign(a,{qb:(a.qb||0)+got,qd:today,dq:had+got,lt:Date.now(),paid:[...paid,key].slice(-100)});res.got=got;
  }else if(b.act==='buy'){
    const n=Math.floor(+b.n),cost=PRICE[b.p]*n;
    if(!PRICE[b.p]||!(n>=1&&n<=100))return no('Bad order');
    if((a.qb||0)<cost)return no('You need '+cost+' Quizbucks and have '+(a.qb||0)+'.');
    a.qb-=cost;
    res.rolls=Array.from({length:n},()=>{let r=rnd()*100,s=0,t='unc';for(const k in ODDS){s+=ODDS[k];if(r<s){t=k;break}}
      const L=SKINS[b.p][t],id=L[Math.floor(rnd()*L.length)];if(!own.includes(id))own.push(id);cnt[id]=(cnt[id]||0)+1;return[id,t]});
  }else if(b.act==='sell'){
    const id=b.id,n=Math.floor(+b.n),f=find(id);
    if(!f||!(n>=1&&n<=(cnt[id]||0)-(free[id]||0)))return no('You do not have that many to sell.');
    cnt[id]-=n;res.got=n*SELL[PRICE[f.p]][f.t];a.qb=(a.qb||0)+res.got;
    if(!cnt[id]){delete cnt[id];own.splice(own.indexOf(id),1)}
  }else if(b.act==='creator'){
    if(!/creator/i.test(a.username||b.acc))return no('Creator accounts only.',403);
    const rows=async(col,extra='',...v)=>(await DB.prepare('SELECT path,data,upd FROM docs WHERE col=?'+extra+' ORDER BY upd DESC LIMIT 500').bind(col,...v).all()).results.map(x=>({id:x.path.split('/').pop(),path:x.path,d:JSON.parse(x.data)}));
    if(b.do==='accounts')return out({ok:true,list:(await rows('accounts')).map(x=>[x.id,'@'+(x.d.username||x.id)+' · '+(x.d.qb||0)+' Quizbucks · '+(x.d.own||[]).length+' skins'])});
    if(b.do==='quizzes')return out({ok:true,list:(await rows('quizzes')).map(x=>[x.id,x.d.title||x.id])});
    if(b.do==='matches'){const L=(await rows('games',' AND upd>?',Date.now()-72e5)).filter(x=>x.d.state!=='end');
      return out({ok:true,list:await Promise.all(L.slice(0,40).map(async x=>{const c=await DB.prepare('SELECT COUNT(*) n FROM docs WHERE col=?').bind(x.path+'/players').first();return[x.id,'PIN '+x.id+' · '+(x.d.mode||'quiz')+' · '+(x.d.state||'?')+' · '+c.n+' players']}))})}
    if(b.do==='delquiz'){const p='quizzes/'+b.id;await DB.batch([DB.prepare('UPDATE cols SET rev=rev+1 WHERE col=?').bind('quizzes'),DB.prepare('DELETE FROM docs WHERE path=?').bind(p)]);return out({ok:true})}
    if(b.do==='bucks')a.qb=(a.qb||0)+Math.max(0,Math.min(1e6,Math.floor(+b.n)||0));
    else if(b.do==='skins'){for(const P of Object.values(SKINS))for(const L of Object.values(P))for(const i of L)if(!cnt[i]){own.push(i);cnt[i]=1;free[i]=1}}
    else if(b.do==='clear'){own.length=0;for(const k in cnt)delete cnt[k];for(const k in free)delete free[k]}
    else return no('Unknown tool');
  }else return no('Unknown action');
  Object.assign(a,{own,cnt,free});
  const col='accounts';
  const r=await DB.batch([DB.prepare('UPDATE cols SET rev=rev+1 WHERE col=?').bind(col),
    DB.prepare('UPDATE docs SET data=?,rev=(SELECT rev FROM cols WHERE col=?),upd=? WHERE path=? AND rev=?').bind(JSON.stringify(a),col,Date.now(),path,row.rev)]);
  if(!r[1].meta.changes)return no('Busy, try again.',409);
  delete a.hash;delete a.email;
  return out({ok:true,...res,account:a});
}

export async function onRequest(ctx){
  const {request,env,next}=ctx;
  if(request.method!=='POST'||!new URL(request.url).pathname.endsWith('/api/db')||!env.DB)return next();
  let b;try{b=await request.clone().json()}catch(e){return next()}
  if(b.op==='qb'||b.op==='login')return wallet(env.DB,b);
  const isAcc=p=>typeof p==='string'&&(p==='accounts'||p.startsWith('accounts/'));
  let forward=request;
  if(isAcc(b.p)&&['set','update','delete'].includes(b.op)){
    const row=await read(env.DB,b.p),a=row&&JSON.parse(row.data);
    if(b.op==='set'){
      if(a)return no('Not allowed',403);
      // nobody can register a creator name unless you switch this on in Cloudflare
      if(/creator/i.test(b.p+' '+((b.d||{}).username||''))&&!env.ALLOW_CREATOR)return no('That username is reserved.',403);
      for(const k of LOCKED)if(!['hash','salt','username'].includes(k))delete (b.d||{})[k];
    }else{
      if(!a||b.auth!==a.hash)return no('Please log in again.',401);
      for(const k of LOCKED)delete (b.d||{})[k];
    }
    forward=new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(b)});
  }
  const res=await next(forward);
  if(!(isAcc(b.p)||(b.w||[]).some(w=>isAcc(w.p))))return res;
  const j=await res.json(),hide=d=>{if(d&&d.username){delete d.hash;delete d.email}};
  hide(j.data);(j.r||[]).forEach(x=>hide(x.data));
  return out(j,res.status);
}
