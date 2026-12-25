// Veerkrachtige Buurt: docentscherm (beamer), telefoonscherm per rol en Firebase-koppeling.
{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k){try{return localStorage.getItem(k);}catch(e){return null;}},set(k,v){try{localStorage.setItem(k,v);}catch(e){}}};
const qs=new URLSearchParams(location.search);
let code=(qs.get('spel')||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const offline=qs.has('offline');
/* taal: vertalingen van het model staan in lang.js */
let LANG=(()=>{const v=store.get('vb-lang');return v==='nl'||v==='en'?v:(navigator.language||'nl').toLowerCase().startsWith('nl')?'nl':'en';})();
const tr=(nl,en)=>LANG==='en'?en:nl;
applyLang(LANG);
const both=fn=>{const l=LANG,o={};for(const k of['nl','en']){LANG=k;applyLang(k);o[k]=fn();}LANG=l;applyLang(l);return o;};
const stTxt=s=>!s?'':typeof s==='object'?s[LANG]||s.nl||'':s==='gebouwd'?tr('gebouwd','built'):s==='teruggedraaid'?tr('teruggedraaid','undone'):s;
function staticLang(){document.documentElement.lang=LANG;document.title=tr('Veerkrachtige Buurt','Resilient Neighbourhood');
  document.querySelectorAll('[data-en]').forEach(e=>{if(e.dataset.nl==null)e.dataset.nl=e.textContent;e.textContent=e.dataset[LANG];});
  document.querySelectorAll('[data-lang]').forEach(b=>{const on=b.dataset.lang===LANG;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);});}
staticLang();
let homeArgs=null;
function setLang(l){if(l===LANG)return;LANG=l;store.set('vb-lang',l);applyLang(l);staticLang();
  const n=$('#nm')?.value,j=$('#joinf');if(j)j.remove();
  if(S)render();else if(homeArgs)renderHome(...homeArgs);
  if(n!=null&&$('#nm'))$('#nm').value=n;}
let offset=0,S=null,teacher=false,online=false,uid=null,fdb=null,G=null,joined=false,saving=Promise.resolve();
let players={},props={},votes={};
const UI={shown:{},open:null,fund:{},amt:{},goal:false,draft:null,armed:false};
let animated=false;const handled=new Set();

const fmt=()=>FORMATS[S?.format]||FORMATS.standaard,ridx=()=>Math.max(0,fmt().seq.indexOf(S.round)),lastRound=()=>ridx()>=fmt().seq.length-1;
function fresh(f){f=FORMATS[f]?f:'standaard';const b={};ACTORS.forEach(a=>b[a.id]=a.b*FORMATS[f].k);return{format:f,label:'',timer:null,picked:{},started:false,mode:'auto',roles:{},round:FORMATS[f].seq[0],phase:0,budgets:b,built:{},order:[],crisis:null,result:null,deck:CR.map(c=>c.id),history:[],buys:[],done:false};}
function norm(s){
  s=s&&typeof s==='object'?s:{};const f=fresh(s.format);
  Object.keys(f).forEach(k=>{if(s[k]==null)s[k]=f[k];});
  ACTORS.forEach(a=>{if(s.budgets[a.id]==null)s.budgets[a.id]=0;});
  ['order','deck','history','buys'].forEach(k=>{if(!Array.isArray(s[k]))s[k]=Object.values(s[k]||{});});
  if(!s.deck.length)s.deck=CR.map(c=>c.id);
  if(s.result){if(!Array.isArray(s.result.f))s.result.f=Object.values(s.result.f||{});if(!Array.isArray(s.result.avg))s.result.avg=Object.values(s.result.avg||{});}
  s.buys.forEach(b=>{if(!b.shares)b.shares={};});
  return s;
}
function toast(t){const d=document.createElement('div');d.className='toast';d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),3500);}
function save(){
  if(online&&teacher){const clean=JSON.parse(JSON.stringify(S));saving=saving.then(()=>G.child('state').set(clean)).catch(e=>toast(tr('Opslaan mislukt: ','Saving failed: ')+(e?.code||e?.message||'error')));}
  else store.set(offKey(),JSON.stringify(S));
}
const offKey=()=>S?.format==='kort'?'vb-offline-kort':'vb-offline';
const totalBudget=()=>Object.values(S.budgets).reduce((a,b)=>a+b,0);
const hasPv=()=>['pv_part','pv_corp','pv_bedr'].some(id=>S.built[id]!=null);
const joinUrl=()=>location.origin+location.pathname+'?spel='+code;
const rolePlayers=r=>Object.keys(S.roles).filter(u=>S.roles[u]===r&&players[u]);
const pname=u=>players[u]?.name||tr('Speler','Player');
const dotc=r=>`<span class="dot" style="background:${AC[r]?.col||'var(--line)'}"></span>`;
function show(v){['home','lobby','game','player'].forEach(id=>{$('#'+id).hidden=id!==v;});}

/* ---------- regels voor voorstellen en kopen ---------- */
const sumv=o=>Object.values(o||{}).reduce((a,b)=>a+(+b||0),0);
const toInt=v=>Math.max(0,Math.round(+v||0));
function pledges(p,pid){
  if(p.status==='gebouwd'&&p.sh)return p.sh;
  const pl={},cap=r=>Math.max(0,S.budgets[r]||0);
  if(p.role)pl[p.role]=Math.min(toInt(p.own),cap(p.role));
  const vs=votes[pid]||{};
  Object.keys(vs).forEach(u=>{const r=S.roles[u],v=vs[u];if(!r||typeof v!=='number'||v<0)return;pl[r]=Math.max(pl[r]||0,Math.min(toInt(v),cap(r)));});
  return pl;
}
function ownerOk(p,pid){
  const o=AX[p.act].o;if(p.role===o)return'ja';
  const mem=rolePlayers(o);if(!mem.length)return'ja';
  const vs=votes[pid]||{};
  if(mem.some(u=>vs[u]===-1))return'nee';
  if(mem.some(u=>typeof vs[u]==='number'&&vs[u]>=0))return'ja';
  return'wacht';
}
function fitShares(act,pl){
  const c=AX[act].c,tot=sumv(pl),sh={},ks=Object.keys(pl).filter(k=>pl[k]>0);
  if(tot<=c){ks.forEach(k=>sh[k]=pl[k]);return sh;}
  let left=c;ks.forEach((k,i)=>{const v=i===ks.length-1?Math.min(pl[k],left):Math.min(pl[k],Math.round(pl[k]*c/tot));sh[k]=v;left-=v;});
  return sh;
}
function stateProblem(act){
  const x=AX[act],m=M(S);
  if(S.built[act]!=null)return tr('al gebouwd','already built');
  if(S.crisis||S.phase!==1||!S.started||S.done)return tr('investeren is nu gesloten','investing is closed now');
  if(x.p&&m.green<1)return tr('geen groen veld meer vrij','no green space left');
  if(x.req==='pv'&&!hasPv())return tr('eerst zon-pv in de buurt nodig','needs solar PV in the neighbourhood first');
  return'';
}
function buyProblem(act,sh){
  const e=stateProblem(act);if(e)return e;
  const c=AX[act].c,tot=sumv(sh);
  const short=Object.keys(sh).filter(r=>sh[r]>S.budgets[r]);
  if(short.length)return tr('te weinig budget bij ','not enough budget: ')+short.map(r=>AC[r].n).join(', ');
  if(tot<c)return tr(`nog ${c-tot} k€ nodig`,`${c-tot} k€ still needed`);
  if(tot>c)return tr(`${tot-c} k€ te veel`,`${tot-c} k€ too much`);
  return'';
}
function buy(act,sh,pid){
  const shares={};Object.keys(sh).forEach(r=>{if(sh[r]>0){S.budgets[r]-=sh[r];shares[r]=sh[r];}});
  S.built[act]=S.round;S.order.push(act);S.buys.push({id:act,shares,round:S.round,pid:pid||null});return shares;
}
function processProps(){
  if(!teacher||!online||!S)return;let changed=false;
  for(const[pid,p]of Object.entries(props)){
    if(!p||!AX[p.act]||p.status||handled.has(pid))continue;
    const ok=ownerOk(p,pid);
    if(ok==='nee'){handled.add(pid);G.child('props/'+pid+'/status').set(both(()=>tr('afgewezen door ','rejected by ')+AC[AX[p.act].o].n));continue;}
    if(ok!=='ja')continue;
    const sh=fitShares(p.act,pledges(p,pid));if(sumv(sh)<AX[p.act].c)continue;
    handled.add(pid);const err=buyProblem(p.act,sh);
    if(err){G.child('props/'+pid+'/status').set(both(()=>buyProblem(p.act,sh)));continue;}
    const got=buy(p.act,sh,pid);changed=true;G.child('props/'+pid).update({status:'gebouwd',sh:got});
  }
  if(changed){save();}
}
function assign(){
  if(!teacher||!online||!S)return;let ch=false;
  Object.keys(S.roles).forEach(u=>{if(!players[u]){delete S.roles[u];delete S.picked[u];ch=true;}});
  const ids=Object.keys(players),max=Math.max(1,Math.ceil(ids.length/ACTORS.length));
  const cnt=r=>Object.values(S.roles).filter(x=>x===r).length;
  ids.forEach(u=>{
    const p=players[u];
    if(S.mode==='auto'&&!S.roles[u]){S.roles[u]=ACTORS.reduce((b,a)=>cnt(a.id)<cnt(b)?a.id:b,ACTORS[0].id);ch=true;}
    // een keuze telt één keer; daarna blijft wat de spelleider wisselt of rouleert staan
    if(S.mode==='kies'&&p.pick&&AC[p.pick]&&S.picked[u]!==p.pick&&(S.roles[u]===p.pick||cnt(p.pick)<max)){S.roles[u]=p.pick;S.picked[u]=p.pick;ch=true;}
  });
  if(ch)save();
}

/* ---------- iconen ---------- */
const IC={
house:'<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
flat:'<path d="M4 21V4h11v17"/><path d="M15 10h5v11"/><path d="M8 8h3M8 12h3M8 16h3"/><path d="M2 21h20"/>',
hall:'<path d="M3 9l9-5 9 5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 20h18"/>',
pylon:'<path d="M12 2L7 22M12 2l5 20"/><path d="M8.5 9h7M7.5 14h9M4 6h16"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
van:'<path d="M2 6h12v10H2zM14 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
cross:'<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
battery:'<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2"/><path d="M11 9l-2 3h4l-2 3"/>',
plug:'<path d="M9 2v5M15 2v5"/><path d="M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v5"/>',
noplug:'<path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v5"/><path d="M3 3l18 18"/>',
layers:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
flame:'<path d="M12 22a7 7 0 0 0 7-7c0-5-7-13-7-13S5 10 5 15a7 7 0 0 0 7 7z"/><path d="M12 22a3 3 0 0 0 3-3c0-2-3-5-3-5s-3 3-3 5a3 3 0 0 0 3 3z"/>',
car:'<path d="M3 13l2-6h14l2 6v5H3z"/><circle cx="7" cy="18" r="1.5"/><circle cx="17" cy="18" r="1.5"/><path d="M3 13h18"/>',
loop:'<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
arrows:'<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
share:'<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 11l7.6-4M8.2 13l7.6 4"/>',
chip:'<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
waves:'<path d="M3 8c3-2 6 2 9 0s6 2 9 0M3 13c3-2 6 2 9 0s6 2 9 0M3 18c3-2 6 2 9 0s6 2 9 0"/>',
fuel:'<path d="M4 21V4h9v17M2 21h13"/><path d="M13 8h3l3 3v7a2 2 0 0 1-4 0v-4h-2"/><path d="M7 8h3"/>',
tower:'<path d="M5 21h14M7 21V9l5-5 5 5v12"/><path d="M11 10l-2 4h4l-2 4"/>',
snow:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9 4l3 2 3-2M9 20l3-2 3 2"/>',
drop:'<path d="M12 2s7 8 7 13a7 7 0 0 1-14 0c0-5 7-13 7-13z"/>',
therm:'<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>',
euro:'<path d="M18 6a7 7 0 1 0 0 12"/><path d="M4 10h10M4 14h10"/>',
bug:'<rect x="7" y="7" width="10" height="13" rx="5"/><path d="M12 7V4M9 4l1 3M15 4l-1 3M3 11h4M17 11h4M3 17h4M17 17h4"/>',
heart:'<path d="M12 21s-8-5.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 11-8 11z"/>',
tree:'<path d="M12 2l6 9h-3l4 6H5l4-6H6z"/><path d="M12 17v5"/>',
cloud:'<path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
branch:'<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 7v10M6 12h10"/>',
homeheart:'<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M12 17s-3-1.8-3-3.6a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 1.8-3 3.6-3 3.6z"/>',
coin:'<circle cx="12" cy="12" r="8"/><path d="M15 9a3 3 0 1 0 0 6M8 11h5M8 13h5"/>'};
const icon=n=>`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]||''}</svg>`;
const ROLEI={bew:'house',corp:'flat',gem:'hall',net:'pylon',coop:'sun',ond:'van',zorg:'cross'};
const ACTI={pv_part:'sun',iso_part:'layers',slim:'plug',thuisbat:'battery',pv_corp:'sun',iso_corp:'layers',buffer:'waves',buurtbat:'battery',laadplein:'car',warmeplek:'flame',netverz:'tower',island:'bolt',ring:'loop',flex:'arrows',pv_bedr:'sun',delen:'share',lokaal:'chip',v2g:'van',zorgbat:'battery',diesel:'fuel',noodplan:'heart',proces:'loop',bedrijfsbat:'battery',protocol:'clock'};
const CRI={uitval:'noplug',flaute:'snow',congestie:'bolt',prijs:'euro',hitte:'therm',cyber:'bug',water:'drop'};
const col=r=>AC[r]?.col||'#567';

/* ---------- isometrisch diorama ---------- */
const TW=56,TH=28,OX=324,OY=120;
const P=(gx,gy,z)=>[(gx-gy)*TW/2+OX,(gx+gy)*TH/2+OY-(z||0)];
const pts=a=>a.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
const poly=(a,f,ex)=>`<polygon points="${pts(a)}" fill="${f}" ${ex||''}/>`;
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return((h>>>0)%1000)/1000;};
const MAT={grass:['#8fc463','#7a5a3e','#5f452f'],brick:['#c8734f','#b25f3f','#8f4a31'],brick2:['#e3b48c','#d39f76','#b07f59'],concrete:['#e4e0d8','#cfc9bd','#a9a296'],clad:['#e2eedc','#c4dabb','#9fbb94'],white:['#f6f2ee','#e9e1da','#c9bfb6'],yellowb:['#f0cf7a','#dcb45c','#b98f3e'],blue:['#d6e5f1','#b7cde0','#91aac0'],shed:['#a9b8c4','#8d9eab','#6f808d'],msr:['#6d8e81','#58786b','#435d53'],dark:['#3a4247','#2b3236','#1d2225'],bat:['#ffd75e','#e6b93a','#c49524'],vanw:['#ffffff','#e6eaee','#c3cad1'],red:['#e2574a','#c8463a','#a3362c'],blu:['#5b8def','#4673d0','#3459a8'],grey:['#8a929a','#737b83','#5c636a']};
function box(gx,gy,w,d,h,m,z0,noTop){
  const c=MAT[m],z=z0||0,A=P(gx,gy,z+h),B=P(gx+w,gy,z+h),C=P(gx+w,gy+d,z+h),D=P(gx,gy+d,z+h),B0=P(gx+w,gy,z),C0=P(gx+w,gy+d,z),D0=P(gx,gy+d,z);
  return poly([D0,C0,C,D],c[1])+poly([C0,B0,B,C],c[2])+(noTop?'':poly([A,B,C,D],c[0]));
}
function wins(gx,gy,w,d,h,rows,cl,cr,key,av){
  let s='';
  const face=(p0,p1,cols,f)=>{for(let r=0;r<rows;r++){const z1=h*(r+0.32)/rows,z2=h*(r+0.78)/rows;for(let c=0;c<cols;c++){const a=lerp(p0,p1,(c+0.25)/cols),b=lerp(p0,p1,(c+0.75)/cols);const lit=av!=null&&hash(key+f+r+'.'+c)<av;s+=`<polygon class="win${lit?' lit':''}" points="${pts([[a[0],a[1]-z1],[b[0],b[1]-z1],[b[0],b[1]-z2],[a[0],a[1]-z2]])}"/>`;}}};
  face(P(gx,gy+d),P(gx+w,gy+d),cl,'L');face(P(gx+w,gy+d),P(gx+w,gy),cr,'R');
  return s;
}
const roofInset=(gx,gy,w,d,h,m)=>poly([P(gx+m,gy+m,h),P(gx+w-m,gy+m,h),P(gx+w-m,gy+d-m,h),P(gx+m,gy+d-m,h)],'#2b3f8c','stroke="#8fa6ff" stroke-width=".8"');
function tree(gx,gy,s){const b=P(gx,gy),k=s||1;return`<g class="bld"><path d="M${b[0]} ${b[1]}v-${10*k}" stroke="#6b4b2c" stroke-width="${3*k}"/><ellipse cx="${b[0]}" cy="${b[1]-17*k}" rx="${10*k}" ry="${12*k}" fill="#4f9a4a"/><ellipse cx="${b[0]-3*k}" cy="${b[1]-21*k}" rx="${5*k}" ry="${6*k}" fill="#6dbb5f"/></g>`;}
function cyl(gx,gy,r,h,f){const b=P(gx,gy);return`<g class="bld"><rect x="${b[0]-r}" y="${b[1]-h}" width="${2*r}" height="${h}" fill="${f}"/><ellipse cx="${b[0]}" cy="${b[1]}" rx="${r}" ry="${r/2}" fill="${f}"/><ellipse cx="${b[0]}" cy="${b[1]-h}" rx="${r}" ry="${r/2}" fill="#fff"/></g>`;}
function house(gx,gy,key,av,o){
  const h=22,rh=13,A=P(gx,gy,h),B=P(gx+1,gy,h),C=P(gx+1,gy+1,h),D=P(gx,gy+1,h),R1=P(gx,gy+.5,h+rh),R2=P(gx+1,gy+.5,h+rh),m=o.iso?'brick2':'brick';
  let s=`<g class="bld">${box(gx,gy,1,1,h,m,0,true)}${poly([A,B,R2,R1],'#5a3d32')}${poly([B,C,R2],MAT[m][2])}${poly([D,C,R2,R1],'#7a5444')}`;
  if(o.pv){const q=(u,v)=>lerp(lerp(D,C,u),lerp(R1,R2,u),v);s+=poly([q(.12,.2),q(.88,.2),q(.88,.82),q(.12,.82)],'#2b3f8c','stroke="#8fa6ff" stroke-width=".8"');}
  s+='</g>'+wins(gx,gy,1,1,h,1,2,1,key,av);
  if(o.bat)s+=`<g class="bld">${box(gx+.72,gy+1.05,.22,.14,9,'bat')}</g>`;
  if(o.slim)s+=`<g class="bld">${box(gx+.12,gy+1.08,.08,.08,13,'blu')}</g>`;
  return s;
}
function drawMap(m,av){
  const B=id=>S.built[id]!=null,items=[],add=(k,s)=>items.push({k,s});
  const a=av||null,aH=a?a[2]:null,aZ=a?a[0]:null,aK=a?a[1]:null,aB=a?a[3]:null;
  let g=`<defs><pattern id="wipP" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#ffc53d"/><rect width="4" height="8" fill="#2a2a2a"/></pattern><radialGradient id="glowG"><stop offset="0" stop-color="#ffcf5a" stop-opacity=".8"/><stop offset="1" stop-color="#ffcf5a" stop-opacity="0"/></radialGradient></defs>`;
  g+=`<g class="bld">${box(0,0,14,10,14,'grass',-14)}`;
  g+=poly([P(0,5),P(14,5),P(14,6),P(0,6)],'#bdb6a6')+poly([P(9,0),P(10,0),P(10,10),P(9,10)],'#bdb6a6');
  for(let i=0;i<14;i+=1)if(i!==9)g+=`<path d="M${P(i+.2,5.5).join(' ')}L${P(i+.6,5.5).join(' ')}" stroke="#fff" stroke-width="1.5"/>`;
  for(let i=0;i<10;i+=1)if(i!==5)g+=`<path d="M${P(9.5,i+.2).join(' ')}L${P(9.5,i+.6).join(' ')}" stroke="#fff" stroke-width="1.5"/>`;
  g+=`<polyline points="${pts([P(13.4,1.8),P(13.4,5.35),P(.1,5.35)])}" fill="none" stroke="#f5b700" stroke-width="2.5"/><polyline points="${pts([P(9.35,5.35),P(9.35,9.9)])}" fill="none" stroke="#f5b700" stroke-width="2.5"/><polyline points="${pts([P(13.4,8),P(13.4,5.35)])}" fill="none" stroke="#f5b700" stroke-width="2.5"/>`;
  if(B('ring'))g+=`<polyline points="${pts([P(13.85,1.8),P(13.85,8)])}" fill="none" stroke="#2a5bd7" stroke-width="3" stroke-dasharray="7 5"/>`;
  const GP=[[6,6,2,1],[10,3,2,1.2],[12,6,1,2]],used=S.order.filter(id=>AX[id].p);
  GP.forEach((p,i)=>{g+=poly([P(p[0],p[1]),P(p[0]+p[2],p[1]),P(p[0]+p[2],p[1]+p[3]),P(p[0],p[1]+p[3])],used[i]?'#9b968a':'#a8d97a');});
  g+='</g>';
  GP.forEach((p,i)=>{const id=used[i],[x,y,w,d]=p;
    if(!id){add(x+y+1,tree(x+w*.3,y+d*.5,.9)+tree(x+w*.75,y+d*.4,.7));return;}
    if(id==='buurtbat')add(x+y+w+d,`<g class="bld">${box(x+w/2-.7,y+d/2-.3,1.4,.6,14,'dark')}${poly([P(x+w/2-.7,y+d/2-.3,14),P(x+w/2+.7,y+d/2-.3,14),P(x+w/2+.7,y+d/2-.1,14),P(x+w/2-.7,y+d/2-.1,14)],'#ffc53d')}</g>`);
    if(id==='laadplein'){let s='';const n=Math.max(1,Math.floor(Math.max(w,d)/.6));for(let k=0;k<n;k++){const cx=w>=d?x+.15+k*.6:x+.25,cy=w>=d?y+.3:y+.15+k*.6;s+=box(cx,cy,.42,.26,7,k%2?'red':'blu')+box(cx+.05,cy-.12,.06,.06,12,'grey');}add(x+y+w+d,`<g class="bld">${s}</g>`);}
    if(id==='netverz'){const ready=m.h.netverz;add(x+y+w+d,`<g class="bld">${ready?box(x+w/2-.4,y+d/2-.4,.8,.8,16,'msr'):poly([P(x+w/2-.4,y+d/2+.4),P(x+w/2+.4,y+d/2+.4),P(x+w/2+.4,y+d/2+.4,16),P(x+w/2-.4,y+d/2+.4,16)],'url(#wipP)')+box(x+w/2-.4,y+d/2-.4,.8,.8,6,'grey')}</g>`);}
  });
  const flat=B('iso_corp')?'clad':'concrete';
  [[1,1],[4,1],[7,1]].forEach(([x,y],i)=>{let s=`<g class="bld">${box(x,y,2,2,62,flat)}${B('pv_corp')?roofInset(x,y,2,2,62,.25):''}</g>`+wins(x,y,2,2,62,4,4,4,'f'+i,aH);if(B('buffer'))s+=cyl(x+2.15,y+1.7,6,16,'#e8eef5');add(x+y+4,s);});
  const ho={pv:B('pv_part'),iso:B('iso_part'),bat:B('thuisbat'),slim:B('slim')};
  for(let i=0;i<6;i++)add(1+i+3+2,house(1+i,3,'h'+i,aH,{...ho,bat:ho.bat&&i%2===0}));
  for(let i=0;i<4;i++)add(1+i+6+2,house(1+i,6,'k'+i,aH,{...ho,bat:ho.bat&&i%2===1}));
  add(16,`<g class="bld">${box(10,1,3,2,40,'white')}${poly([P(11.3,1.75,40),P(11.7,1.75,40),P(11.7,2.25,40),P(11.3,2.25,40)],'#d0335a')}${poly([P(11.05,1.9,40),P(11.95,1.9,40),P(11.95,2.1,40),P(11.05,2.1,40)],'#d0335a')}</g>`+wins(10,1,3,2,40,2,5,3,'z',aZ));
  if(B('zorgbat'))add(16.2,`<g class="bld">${box(12.3,3.1,.6,.45,10,'dark')}${poly([P(12.3,3.1,10),P(12.9,3.1,10),P(12.9,3.25,10),P(12.3,3.25,10)],'#ffc53d')}</g>`);
  if(B('diesel')){const b=P(13.4,3.6);add(17.2,`<g class="bld">${box(13.1,3.3,.6,.45,10,'grey')}<circle cx="${b[0]}" cy="${b[1]-22}" r="5" fill="#b9c0c6" opacity=".8"/><circle cx="${b[0]+5}" cy="${b[1]-32}" r="4" fill="#b9c0c6" opacity=".6"/></g>`);}
  [[13,1],[13,8]].forEach(([x,y],i)=>{const c=P(x+.4,y+.4);let s='';if(B('island'))s+=`<ellipse cx="${c[0]}" cy="${c[1]}" rx="34" ry="17" fill="none" stroke="#ffc53d" stroke-width="3" stroke-dasharray="6 4"/>`;s+=`<g class="bld">${box(x,y,.8,.8,16,'msr')}${poly([lerp(P(x,y+.8,4),P(x+.8,y+.8,4),.35),lerp(P(x,y+.8,4),P(x+.8,y+.8,4),.65),lerp(P(x,y+.8,12),P(x+.8,y+.8,12),.5)],'#ffc53d')}</g>`;add(x+y+1.6,s);});
  const bh=P(11,7);
  add(20,(B('warmeplek')?`<ellipse class="glow" cx="${bh[0]}" cy="${bh[1]}" rx="${70*(a&&aK>.5?1:0)}" ry="${36*(a&&aK>.5?1:0)}" fill="url(#glowG)"/>`:'')+`<g class="bld">${box(10,6,2,2,28,'yellowb')}${B('warmeplek')?poly([P(10,8,22),P(12,8,22),P(12,8.35,17),P(10,8.35,17)],'#e8752a'):''}</g>`+wins(10,6,2,2,28,2,3,3,'b',aK));
  add(22,`<g class="bld">${box(10,8.3,2,1.5,22,'blue')}${poly([P(10,9.8,14),P(12,9.8,14),P(12,9.8,20),P(10,9.8,20)],'#2f9e5b')}</g>`+wins(10,8.3,2,1.5,22,1,4,2,'s',aB));
  add(13,`<g class="bld">${box(1,8,3,1.8,30,'shed')}${B('pv_bedr')?roofInset(1,8,3,1.8,30,.2):''}</g>`+wins(1,8,3,1.8,30,1,5,2,'w',aB));
  if(B('v2g'))[0,1,2].forEach(i=>add(12.4+i*.6,`<g class="bld">${box(4.15,8.15+i*.6,.6,.38,9,'vanw')}${poly([P(4.15,8.53+i*.6,4),P(4.75,8.53+i*.6,4),P(4.75,8.53+i*.6,6),P(4.15,8.53+i*.6,6)],'#2a5bd7')}</g>`));
  if(B('bedrijfsbat'))add(13.4,`<g class="bld">${box(3.1,9.9,.7,.4,11,'bat')}</g>`);
  add(14.5,`<g class="bld">${poly([P(5,8),P(8,8),P(8,9.8),P(5,9.8)],'#9b968a')}${[0,1,2,3,4].map(k=>`<path d="M${P(5.5+k*.55,8.1).join(' ')}L${P(5.5+k*.55,8.6).join(' ')}" stroke="#fff" stroke-width="1"/>`).join('')}${box(5.6,8.15,.42,.26,7,'red')}${box(6.7,8.15,.42,.26,7,'grey')}</g>`);
  [[7.5,3.5],[8.4,3.7],[.5,7.4],[.5,9.2],[8.6,8.4],[8.6,9.4],[12.9,4.4],[4.6,6.6],[5.3,6.6]].forEach(([x,y])=>add(x+y,tree(x,y,.8)));
  items.sort((p,q)=>p.k-q.k);
  $('#map').innerHTML=g+items.map(x=>x.s).join('');
}

/* ---------- HUD (docentscherm) ---------- */
const now=()=>Date.now()+offset;
const clockTxt=()=>{const t=S?.timer;if(!t)return'';const s=Math.ceil((t.end?Math.max(0,t.end-now()):t.left||0)/1000);return s<=0?tr('Tijd is om','Time’s up'):Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+(t.end?'':tr(' · pauze',' · paused'));};
function tick(){const x=clockTxt();document.querySelectorAll('[data-clock]').forEach(e=>{if(e.textContent!==x)e.textContent=x;});}
setInterval(tick,500);
function renderTop(){
  const st=$('#stage'),cr=S.phase>=2&&S.crisis&&!S.done?S.crisis:null;
  st.classList.toggle('night',!!cr&&cr!=='hitte');st.classList.toggle('heat',cr==='hitte');
  $('#wx').className='wx'+(cr==='flaute'?' snow':cr==='water'||cr==='uitval'?' rain':'');
  $('#hudtl').innerHTML=`<div class="tt">${tr('Veerkrachtige Buurt','Resilient Neighbourhood')}${online?tr(' · meedoen met code ',' · join with code ')+esc(code):''}</div><div class="yr">${S.done?tr('Einde','The end'):YEARS[S.round]}</div><div class="ph">${S.done?tr(`Eindstand na ${fmt().seq.length} rondes`,`Final result after ${fmt().seq.length} rounds`):`${tr(`Ronde ${ridx()+1} van ${fmt().seq.length}`,`Round ${ridx()+1} of ${fmt().seq.length}`)} · ${PH[S.phase]}${cr?' · '+CX[cr].n:''}`}</div>`;
  $('#steps').innerHTML=S.done?'':PH.map((p,i)=>`<button class="tok ${i===S.phase?'on':i<S.phase?'done':''}" data-a="phase" data-i="${i}"><em>${i+1}</em>${p}</button>`).join('');
  $('#timer').innerHTML=S.done?'':S.timer?`<b class="clock" data-clock>${clockTxt()}</b><button class="ghost" data-a="tpause">${S.timer.end?tr('Pauze','Pause'):tr('Hervat','Resume')}</button><button class="ghost" data-a="tstop">Stop</button>`:`<span>Timer</span>${[3,5,10].map(n=>`<button class="ghost" data-a="tset" data-m="${n}">${n} min</button>`).join('')}`;
  const nx=$('#next');nx.style.display=S.done?'none':'';
  nx.textContent=S.phase<4?`${tr('Naar','To')} ${PH[S.phase+1].toLowerCase()}`:!lastRound()?`${tr('Naar','To')} ${YEARS[fmt().seq[ridx()+1]]}`:tr('Naar eindstand','To final result');
  $('#reset').textContent=UI.armed?tr('Zeker? Klik nogmaals','Sure? Click again'):tr('Nieuw spel','New game');
}
function renderMeters(m){
  const last=S.history.find(x=>x.round===S.round);
  const rows=[
    ['cross',tr('Autonomie zorg','Care autonomy'),m.auto>=168?tr('7+ dagen','7+ days'):m.auto+tr(' uur',' h'),cl(m.auto/72),m.auto>=24,tr('Uren dat het zorgcentrum draait bij netuitval','Hours the care centre keeps running during an outage')],
    ['bolt',tr('Netruimte','Grid headroom'),(m.ruimte>0?'+':'')+m.ruimte+' kW',cl((m.ruimte+600)/1200),m.ruimte>=0,tr(`Winterpiek ${rd(m.peak)} kW tegen ${m.cap} kW capaciteit`,`Winter peak ${rd(m.peak)} kW against ${m.cap} kW capacity`)],
    ['arrows',tr('Flexibiliteit','Flexibility'),m.flexKW+' kW',cl(m.flexKW/900),m.flexKW>=300,tr('Verschuifbaar via laden, batterijen en warmte','Can be shifted through charging, batteries and heat')],
    ['branch',tr('Redundantie','Redundancy'),m.red+tr(' van 7',' of 7'),m.red/7,m.red>=4,tr('Verschillende bronnen en voedingsroutes','Different sources and supply routes')],
    ['clock',tr('Hersteltijd','Recovery time'),last?last.rec+tr(' uur',' h'):tr('nog niet getest','not tested yet'),last?cl(1-last.rec/72):0,last?last.rec<=12:null,tr('Uit de stresstest van deze ronde','From this round’s stress test')],
    ['homeheart',tr('Sociale veerkracht','Social resilience'),m.social+'%',m.social/100,m.social>=80,tr('Kwetsbare bewoners met een warme plek','Vulnerable residents with a warm place')]];
  $('#meters').innerHTML=rows.map(r=>`<div class="gauge ${r[4]===null?'':r[4]?'good':'bad'}" title="${r[5]}">${icon(r[0])}<span>${r[1]}</span><b>${r[2]}</b><i><u style="width:${rd(r[3]*100)}%"></u></i></div>`).join('');
  $('#res').innerHTML=[['coin',totalBudget()+' k€','budget'],['heart',m.draag,tr('draagvlak','support')],['tree',m.green+'/3',tr('groen','green')],['cloud',m.co2,tr('CO₂-index','CO₂ index')],['euro',m.risk+'%',tr('energiearmoede','energy poverty')]].map(x=>`<div><span class="coin">${icon(x[0])}</span><span><b>${x[1]}</b> ${x[2]}</span></div>`).join('');
  $('#legend').innerHTML=S.order.length?tr('In de buurt: ','In the neighbourhood: ')+S.order.map(id=>`<span class="${m.h[id]?'':'wip'}">${AX[id].n}${m.h[id]?'':tr(' · in aanbouw',' · under construction')}</span>`).join(''):'';
}

/* ---------- speltafel (docentscherm) ---------- */
const coinv=(v,l)=>`<span class="coinv">${v}<small>${l||'k€'}</small></span>`;
function roleCard(a,body,extra){return`<div class="gcard has-coin" style="--c:${a.col}"><div class="band">${icon(ROLEI[a.id])}<strong>${a.n}</strong>${extra||''}</div><div class="body">${body}</div></div>`;}
function pOnder(m){
  const wip=S.order.filter(id=>!m.h[id]);
  return`<div class="hd"><div><h2>${YEARS[S.round]}${tr(`: wie wil wat?`,`: who wants what?`)}</h2><p class="lead">${tr(`${m.ev} elektrische auto’s en ${m.hp} warmtepompen in de buurt. Verwachte winterpiek ${rd(m.peak)} kW tegen ${m.cap} kW netcapaciteit`,`${m.ev} electric cars and ${m.hp} heat pumps in the neighbourhood. Expected winter peak ${rd(m.peak)} kW against ${m.cap} kW grid capacity`)}${wip.length?tr('. In aanbouw: ','. Under construction: ')+wip.map(id=>AX[id].n).join(', '):''}.${tr(` Elke rol zegt wat ze deze ronde wil bereiken en met wie ze moet samenwerken.`,` Each role says what it wants to achieve this round and who it needs to work with.`)}</p></div></div>
  <div class="hand">${ACTORS.map(a=>{const mem=online?rolePlayers(a.id).map(pname):[];return roleCard(a,`<p>${a.belang}</p>${online?`<p><strong style="color:var(--card-ink)">${mem.length?esc(mem.join(', ')):tr('Geen spelers: de spelleider beslist','No players: the game leader decides')}</strong></p>`:`<div class="secret"><span class="${UI.shown[a.id]?'':'blur'}">${a.doel}</span></div><button data-a="show" data-id="${a.id}">${UI.shown[a.id]?tr('Verberg doel','Hide goal'):tr('Toon verborgen doel','Show hidden goal')}</button>`}`,coinv(S.budgets[a.id]));}).join('')}</div>`;
}
function propCard(pid,p){
  const x=AX[p.act],pl=pledges(p,pid),tot=Math.min(sumv(pl),x.c),ok=ownerOk(p,pid);
  const chips=Object.entries(pl).filter(([,v])=>v>0).map(([r,v])=>`<span class="stamp ok">${AC[r].n} ${v} k€</span>`).join(' ');
  return`<div class="gcard has-coin" style="--c:${col(x.o)}"><div class="band">${icon(ACTI[p.act])}<strong>${x.n}</strong>${coinv(x.c)}</div><div class="body"><p>${tr(`Voorstel van `,`Proposal by `)}${esc(pname(p.by))} (${AC[p.role]?.n||'?'})</p><div class="prog"><u style="width:${rd(100*tot/x.c)}%"></u></div><p><strong style="color:var(--card-ink)">${tr(`${tot} van ${x.c} k€</strong> toegezegd</p><div class="row"`,`${tot} of ${x.c} k€</strong> pledged</p><div class="row"`)} style="gap:6px">${chips}<span class="stamp ${ok==='ja'?'ok':ok==='nee'?'no':'wait'}">${AC[x.o].n} (${tr('eigenaar','owner')}): ${ok==='ja'?tr('akkoord','agreed'):ok==='nee'?tr('nee','no'):tr('wacht','waiting')}</span>${p.status?`<span class="stamp ${p.status==='gebouwd'?'ok':'no'}">${esc(stTxt(p.status))}</span>`:''}</div><div class="row">${p.status?'':`<button data-a="pforce" data-id="${esc(pid)}">${tr(`Nu uitvoeren`,`Build now`)}</button>`}<button data-a="pdel" data-id="${esc(pid)}" style="background:#e9dfcc;color:var(--card-ink)">${tr(`Weghalen</button></div></div></div>`,`Remove</button></div></div></div>`)}`;
}
// maatregelen met bouwtijd: in welke gespeelde ronde zijn ze klaar?
const readyRound=(x,b)=>fmt().seq.find(r=>r>=b+(x.delay||0));
const readyTxt=(x,b)=>{const r=readyRound(x,b);return r==null?tr('Komt niet meer klaar in dit spel','Won’t be ready in this game'):tr('Klaar in ','Ready in ')+YEARS[r];};
const lateNote=x=>x.delay&&S.built[x.id]==null&&readyRound(x,S.round)==null?`<p><strong style="color:var(--red)">${tr('Let op: komt niet meer klaar vóór het einde van het spel.','Note: this won’t be ready before the game ends.')}</strong></p>`:'';
function actionCard(x,m,locked){
  const b=S.built[x.id];let st='',body='';
  if(b!=null)st=m.h[x.id]?`<span class="stamp ok">${tr(`Gebouwd in `,`Built in `)}${YEARS[b]}</span>`:`<span class="stamp wip">${readyTxt(x,b)}</span>`;
  if(b==null&&!locked){
    if(UI.open===x.id){
      const sh=UI.fund,err=buyProblem(x.id,sh);
      body=`<div class="fund">${ACTORS.map(f=>`<label for="f-${x.id}-${f.id}"><span style="flex:1">${f.n} <span class="mute">(${S.budgets[f.id]} k€)</span></span><input type="number" inputmode="numeric" min="0" step="5" max="${S.budgets[f.id]}" id="f-${x.id}-${f.id}" data-a="fund" data-id="${f.id}" value="${sh[f.id]||0}"></label>`).join('')}</div>
      <p>${tr(`Samen <strong style="color:var(--card-ink)" id="fsum">${sumv(sh)} van ${x.c} k€</strong>`,`Together <strong style="color:var(--card-ink)" id="fsum">${sumv(sh)} of ${x.c} k€</strong>`)}</p><span class="warn" id="ferr">${esc(err)}</span>
      <div class="row"><button data-a="build" data-id="${x.id}" id="fbuild" ${err?'disabled':''}>${tr(`Bouwen</button>`,`Build</button>`)}<button data-a="close" style="background:#e9dfcc;color:var(--card-ink)">${tr(`Annuleren`,`Cancel`)}</button></div>`;
    }else body=`<button data-a="open" data-id="${x.id}">${tr(`Financieren`,`Fund`)}</button>`;
  }
  return`<div class="gcard has-coin ${b!=null?'is-built':''}" style="--c:${col(x.o)}"><div class="band">${icon(ACTI[x.id])}<strong>${x.n}</strong>${coinv(x.c)}</div><div class="body"><p>${x.eff}${x.d?`${tr(`. Draagvlak `,`. Support `)}${x.d>0?'+':''}${x.d}`:''}</p>${lateNote(x)}${st}${body}</div></div>`;
}
function pInvest(m){
  const locked=!!S.crisis,cur=S.buys.filter(b=>b.round===S.round);
  const pl=online?Object.entries(props).filter(([,p])=>p&&AX[p.act]).sort((a,b)=>(a[1].ts||0)-(b[1].ts||0)):[];
  let h=`<div class="hd"><div>${tr(`<h2>Investeren</h2>`,`<h2>Investing</h2>`)}<p class="lead">${locked?tr('De stresstest is gespeeld. Investeren kan weer in de volgende ronde.','The stress test has been played. You can invest again next round.'):online?tr('Spelers leggen voorstellen op tafel en zeggen met hun telefoon een bedrag toe. Er wordt gebouwd zodra de kosten gedekt zijn en de eigenaar akkoord is. Een eigenaar zonder spelers is automatisch akkoord. Je kunt hieronder ook zelf kopen, bijvoorbeeld met het budget van een rol zonder spelers.','Players put proposals on the table and pledge an amount on their phone. A measure is built once the costs are covered and the owner agrees. An owner without players agrees automatically. You can also buy below yourself, for example with the budget of a role without players.'):tr('Elke maatregel heeft een eigenaar. Anderen kunnen meebetalen: spreek samen af wie wat inlegt en vul de bedragen in. Budget dat over blijft, schuift door.','Every measure has an owner. Others can contribute: agree who pays what and enter the amounts. Unspent budget carries over.')}</p></div>${cur.length&&!locked?`<button data-a="undo">${tr('Laatste aankoop terugdraaien','Undo last purchase')}</button>`:''}</div>`;
  if(online)h+=`<h3 style="margin:0 0 14px">${tr('Op tafel','On the table')}</h3>${pl.length?`<div class="props">${pl.map(([pid,p])=>propCard(pid,p)).join('')}</div>`:`<p class="lead" style="margin-bottom:10px">${tr('Nog geen voorstellen.','No proposals yet.')}</p>`}`;
  ACTORS.forEach(a=>{h+=`<div class="group"><h3><span class="chipc" style="--c:${a.col}">${icon(ROLEI[a.id])}</span>${a.n} <small>${S.budgets[a.id]}${tr(` k€ in kas</small>`,` k€ available</small>`)}</h3><div class="hand">${A.filter(x=>x.o===a.id).map(x=>actionCard(x,m,locked)).join('')}</div></div>`;});
  return h;
}
function pStress(){
  if(!S.crisis)return`<div class="hd"><div>${tr(`<h2>Stresstest</h2>`,`<h2>Stress test</h2>`)}<p class="lead">${tr(`Trek een crisiskaart, of kies er zelf een. De buurt zoals hij nu is gebouwd wordt uur voor uur doorgerekend.`,`Draw a crisis card, or choose one yourself. The neighbourhood as built now is simulated hour by hour.`)}</p></div></div>
    <div class="backs">${[0,1,2,3,4].map(i=>`<div class="back" style="--i:${i}"></div>`).join('')}</div>
    <button class="go" data-a="draw" style="font-size:20px;padding:12px 26px">${tr(`Trek een crisiskaart</button>`,`Draw a crisis card</button>`)}<p class="lead">${tr(`Of kies zelf:`,`Or choose yourself:`)}</p><div class="deck">${S.deck.map(id=>`<button data-a="pick" data-id="${id}">${icon(CRI[id])}${CX[id].n}</button>`).join('')}</div>`;
  const c=CX[S.crisis],r=S.result;
  return`<div class="crisis"><div class="ccard"><div class="art">${icon(CRI[c.id])}</div><div class="cb"><h2>${c.n}</h2><p>${c.t}</p><div class="score">${r.score}</div><p>${tr(`veerkrachtscore van 100 · hersteltijd <strong>${r.rec} uur</strong> van ${c.dur}`,`resilience score out of 100 · recovery time <strong>${r.rec} hours</strong> of ${c.dur}`)}</p></div></div>
  <div class="board"><h3>${tr(`Hoe de buurt het hield`,`How the neighbourhood held up`)}</h3><p class="lead" style="margin:4px 0 8px">${tr(`Het rode vlak is de resilience triangle: functieverlies × duur. Hoe kleiner, hoe veerkrachtiger.`,`The red area is the resilience triangle: loss of function × duration. The smaller, the more resilient.`)}</p><div class="fig"><svg id="chart"></svg></div>
  <div class="fbars">${FN.map((n,i)=>`<div><span>${n}</span><i><u class="${r.avg[i]<0.7?'low':''}" style="width:${rd(r.avg[i]*100)}%"></u></i><em>${rd(r.avg[i]*100)}%</em></div>`).join('')}</div></div></div>`;
}
function histTable(){
  if(!S.history.length)return`<p class="lead">${tr('Nog geen stresstests gespeeld.','No stress tests played yet.')}</p>`;
  return`<div class="scroll"><table><thead><tr>${tr(`<th>Jaar</th><th>Crisis</th><th class="n">Score</th><th class="n">Hersteltijd</th><th class="n">Netruimte</th><th class="n">Autonomie zorg</th><th class="n">Sociaal</th>`,`<th>Year</th><th>Crisis</th><th class="n">Score</th><th class="n">Recovery time</th><th class="n">Grid headroom</th><th class="n">Care autonomy</th><th class="n">Social</th>`)}</tr></thead><tbody>${S.history.map(x=>`<tr><td>${YEARS[x.round]}</td><td>${CX[x.c].n}</td><td class="n"><strong>${x.score}</strong></td><td class="n">${x.rec} ${tr('u','h')}</td><td class="n">${x.ruimte} kW</td><td class="n">${x.auto>=168?'7+ d':x.auto+tr(' u',' h')}</td><td class="n">${x.social}%</td></tr>`).join('')}</tbody></table></div>`;
}
const avgScore=()=>S.history.length?rd(S.history.reduce((s,x)=>s+x.score,0)/S.history.length):0;
function pScore(){return`<div class="hd"><div><h2>${tr(`Score na `,`Score after `)}${YEARS[S.round]}</h2><p class="lead">${S.history.length?`${tr(`Gemiddelde veerkrachtscore tot nu toe: `,`Average resilience score so far: `)}<strong style="color:var(--amber);font-size:22px">${avgScore()}</strong>${tr(`. Kijk ook naar de prijs ervan: draagvlak, groen en CO₂ staan rechtsboven in de buurt.`,`. Look at what it cost too: support, green space and CO₂ are shown above the neighbourhood.`)}`:tr('Speel eerst de stresstest om deze ronde te scoren.','Play the stress test first to score this round.')}</p></div></div>${histTable()}`;}
const questions=()=>(S.crisis?[CX[S.crisis].q]:[]).concat(GEN);
function pReflect(){return`<div class="hd"><div>${tr(`<h2>Reflectie</h2>`,`<h2>Reflection</h2>`)}<p class="lead">${tr(`Neem vijf minuten voor deze vragen voordat de volgende ronde begint.`,`Take five minutes for these questions before moving on.`)}${online?tr(' Spelers zien ze ook op hun telefoon.',' Players also see them on their phones.'):''}</p></div></div><ol class="q">${questions().map(q=>`<li>${q}</li>`).join('')}</ol>`;}
function goals(m){const H=S.history;return{
  bew:m.risk<=15&&m.draag>=50,corp:S.built.iso_corp!=null&&S.built.iso_corp<=1,gem:m.social>=80&&m.green>=1,
  net:H.length>0&&H.every(x=>x.ruimte>=0),coop:m.pv>=600&&!!m.h.delen,
  ond:H.length>0&&H.reduce((s,x)=>s+x.mob,0)/H.length>=0.85,zorg:m.auto>=24&&!m.h.diesel};}
function pFinal(m){
  const g=goals(m),n=Object.values(g).filter(Boolean).length;
  return`<div class="hd"><div><h2>${tr(`Eindstand: veerkrachtscore `,`Final result: resilience score `)}${avgScore()}</h2><p class="lead">${tr(`${n} van de 7 rollen haalden hun verborgen doel. Bespreek: had de buurt veerkrachtiger kunnen zijn als iemand een eigen doel had losgelaten?`,`${n} of the 7 roles reached their hidden goal. Discuss: could the neighbourhood have been more resilient if someone had let go of their own goal?`)}</p></div></div>
  <div class="hand" style="margin-bottom:24px">${ACTORS.map(a=>roleCard(a,`<span class="stamp ${g[a.id]?'ok':'no'}">${g[a.id]?tr('Doel gehaald','Goal reached'):tr('Niet gehaald','Not reached')}</span><p>${a.doel}</p>`)).join('')}</div>${histTable()}`;
}
function drawChart(){
  const s=document.getElementById('chart');if(!s||!S.result)return;
  const W=s.clientWidth,H=s.clientHeight;if(!W||!H)return;
  const{f,dur}=S.result,ml=44,mr=12,mt=12,mb=30,x=t=>ml+(W-ml-mr)*t/dur,y=v=>mt+(H-mt-mb)*(1-v);
  let p='';f.forEach((v,t)=>{p+=`L${x(t).toFixed(1)} ${y(v).toFixed(1)}L${x(t+1).toFixed(1)} ${y(v).toFixed(1)}`;});
  const step=W<520?24:12;let ax='';
  [0,0.5,1].forEach(v=>{ax+=`<line x1="${ml}" x2="${W-mr}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.15)"/><text x="${ml-6}" y="${y(v)+4}" text-anchor="end">${v*100}%</text>`;});
  for(let t=0;t<=dur;t+=step)ax+=`<text x="${x(t)}" y="${H-8}" text-anchor="middle">${t}${t===0?'':tr(' u',' h')}</text>`;
  s.innerHTML=`${ax}<path d="M${x(0)} ${y(1)}${p}L${x(dur)} ${y(1)}Z" fill="#ff6a58" opacity=".35"/><path class="${animated?'':'ln'}" d="M${p.slice(1)}" fill="none" stroke="#ffc53d" stroke-width="3"/>`;
  animated=true;
}
const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>drawChart()):null;

/* ---------- spelers en rollen (docent) ---------- */
const initials=n=>String(n||'?').trim().split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
function playerList(){
  const ids=Object.keys(players).sort((a,b)=>pname(a).localeCompare(pname(b)));
  const max=Math.max(1,Math.ceil(ids.length/ACTORS.length));
  const modes=[['auto',tr('Automatisch verdelen','Assign automatically')],['kies',tr('Spelers kiezen zelf','Players choose')],['hand',tr('Ik verdeel zelf','I assign roles')]];
  return`<div class="hd"><div><h2>${tr(`Spelers aan tafel`,`Players at the table`)}</h2><p class="lead">${ids.length} ${tr('speler','player')}${ids.length===1?'':'s'}${S.mode==='kies'?tr(` · maximaal ${max} per rol`,` · at most ${max} per role`):''}. ${tr('Tik op een rol onder een naam om te wisselen.','Tap a role below a name to change it.')}</p></div><button data-a="rotate" ${ids.length?'':'disabled'}>${tr(`Rollen rouleren`,`Rotate roles`)}</button></div>
  <div class="seg">${modes.map(([k,t])=>`<button data-a="mode" data-m="${k}" class="${S.mode===k?'on':''}">${t}</button>`).join('')}</div>
  <div class="counts">${ACTORS.map(a=>`<span><b style="--c:${a.col}">${rolePlayers(a.id).length}</b>${a.n}</span>`).join('')}</div>
  <div class="plist">${ids.map(u=>{const r=S.roles[u],p=players[u];return`<div class="pawn"><div class="face ${p.on?'':'off'}" style="--c:${r?col(r):'#5d6b66'}">${esc(initials(pname(u)))}</div><b>${esc(pname(u))}</b><button class="rb" data-a="cyc" data-id="${esc(u)}">${r?AC[r].n:S.mode==='kies'&&p.pick?tr('kiest ','chooses ')+esc(AC[p.pick]?.n||''):tr('geen rol','no role')}</button><button class="x" data-a="kick" data-id="${esc(u)}" aria-label="${tr(`Verwijder `,`Remove `)}${esc(pname(u))}">×</button></div>`;}).join('')||`<p class="lead">${tr('Nog niemand aan tafel. Laat spelers de QR-code scannen.','Nobody at the table yet. Have players scan the QR code.')}</p>`}</div>`;
}
let qrDone='';
function renderLobby(){
  $('#lobbyList').innerHTML=`<h2>${tr(`Lengte van het spel`,`Game length`)}${S.label?' · '+esc(S.label):''}</h2><div class="seg fmt" style="margin:12px 0 28px">${Object.entries(FORMATS).map(([k,f])=>`<button data-a="format" data-f="${k}" class="${S.format===k?'on':''}" aria-pressed="${S.format===k}">${f.n}<small>${f.d}</small></button>`).join('')}</div>`+playerList()+`<p class="lead" style="margin-top:24px"><a href="handleiding.html" target="_blank" rel="noopener">${tr('Open de docentenhandleiding','Open the teacher guide')}</a></p>`;
  $('#codeBig').textContent=code;$('#joinUrl').textContent=joinUrl();
  if(qrDone!==code&&window.QRCode){$('#qr').innerHTML='';try{new QRCode($('#qr'),{text:joinUrl(),width:240,height:240,correctLevel:QRCode.CorrectLevel.M});qrDone=code;}catch(e){}}
}
function renderGame(){
  const m=M(S);renderTop();renderMeters(m);
  drawMap(m,S.phase>=2&&S.result&&!S.done?S.result.avg:null);
  $('#phase').innerHTML=S.done?pFinal(m):[pOnder,pInvest,pStress,pScore,pReflect][S.phase](m);
  $('#pmgr').innerHTML=online?`<details class="players" ${UI.pm?'open':''}><summary>${tr(`Spelers en rollen (${Object.keys(players).length}) · meedoen met code `,`Players and roles (${Object.keys(players).length}) · join with code `)}${esc(code)}</summary>${playerList()}<p class="lead" style="overflow-wrap:anywhere">${tr(`Later instappen: `,`Join later: `)}${esc(joinUrl())}</p></details>`:'';
  const c=document.getElementById('chart');if(c){if(ro){ro.disconnect();ro.observe(c);}drawChart();}
}

/* ---------- telefoonscherm ---------- */
const stampFor=s=>`<span class="stamp ${s==='gebouwd'?'ok':s?'no':'wait'}">${esc(stTxt(s)||tr('wacht op akkoord','waiting for agreement'))}</span>`;
function renderPlayer(){
  const P=$('#player');
  if(!S){P.innerHTML=`<div class="title"><p>${tr('Verbinden…','Connecting…')}</p></div>`;return;}
  if(!joined){
    if($('#joinf'))return; // niet opnieuw tekenen: dat wist een half getypte naam
    P.innerHTML=`<div class="title"><h1>${tr('Veerkrachtige Buurt','Resilient Neighbourhood')}</h1><p>${tr('Spel','Game')} ${esc(code)}</p></div><form class="pb" id="joinf"><div class="sheet"><label for="nm"><strong>${tr(`Je bijnaam`,`Your nickname`)}</strong></label><input type="text" id="nm" maxlength="24" autocomplete="off" required value="${esc(store.get('vb-name')||'')}"><p class="mute">${tr(`Je echte naam is niet nodig. Iedereen in dit spel ziet deze naam.`,`Your real name is not needed. Everyone in this game sees this name.`)}</p><button class="go" type="submit">${tr('Aan tafel','Join the table')}</button></div></form>`;return;
  }
  const role=S.roles[uid];
  if(!role){
    if(S.mode==='kies'){
      const n=Object.keys(players).length,max=Math.max(1,Math.ceil(n/ACTORS.length)),pick=players[uid]?.pick;
      P.innerHTML=`<div class="title">${tr(`<h1>Kies je rol</h1><p>Maximaal ${max} spelers per rol</p>`,`<h1>Choose your role</h1><p>At most ${max} players per role</p>`)}</div><div class="pb">${ACTORS.map(a=>{const c=rolePlayers(a.id).length,full=c>=max;return roleCard(a,`<p>${a.belang}</p><button data-a="pickrole" data-id="${a.id}" ${full||pick===a.id?'disabled':''}>${pick===a.id?tr('Gekozen','Chosen'):full?tr('Vol','Full'):tr('Kies deze rol (','Choose this role (')+c+'/'+max+')'}</button>`);}).join('')}</div>`;
    }else P.innerHTML=`<div class="title"><h1>${tr(`Welkom, `,`Welcome, `)}${esc(players[uid]?.name||'')}</h1><p>${tr('Spel','Game')} ${esc(code)}</p></div><div class="pb"><div class="feltcard"><p>${tr(`De spelleider deelt de rollen uit. Je rolkaart verschijnt hier vanzelf.`,`The game leader is handing out roles. Your role card will appear here.`)}</p></div></div>`;
    return;
  }
  const a=AC[role],m=M(S),team=rolePlayers(role).filter(u=>u!==uid).map(pname);
  const head=`<div class="rolecard" style="--c:${a.col}"><div class="top">${icon(ROLEI[role])}<span class="meta">${S.done?tr('Eindstand','Final result'):S.started?`${tr(`Ronde ${ridx()+1} · `,`Round ${ridx()+1} · `)}${YEARS[S.round]} · ${PH[S.phase]}`:tr('Het spel begint zo','The game starts soon')}</span><h1>${a.n}</h1><span class="meta">${team.length?tr('Met ','With ')+esc(team.join(', ')):tr('Je speelt deze rol alleen','You play this role alone')}</span></div><div class="coins"><span class="coin">${icon('coin')}</span><b>${S.budgets[role]}</b> k€ ${tr('in kas','available')}${S.timer&&!S.done?`<b class="clock" data-clock>${clockTxt()}</b>`:''}</div></div>`;
  const goal=`<div class="sheet"><strong>${tr(`Jouw belang`,`Your interest`)}</strong><p>${a.belang}</p><strong>${tr('Verborgen doel','Hidden goal')}</strong><div class="secret"><span class="${UI.goal?'':'blur'}">${a.doel}</span></div><button data-a="goal" style="background:${a.col};color:#fff">${UI.goal?tr('Verberg','Hide'):tr('Toon mijn doel','Show my goal')}</button></div>`;
  const mini=`<div class="mini"><div><strong>${(m.ruimte>0?'+':'')+m.ruimte} kW</strong>${tr('netruimte','grid headroom')}</div><div><strong>${m.auto>=168?'7+ d':m.auto+tr(' u',' h')}</strong>${tr('autonomie zorg','care autonomy')}</div><div><strong>${m.social}%</strong>${tr('sociaal','social')}</div></div>`;
  let body='';
  if(S.done){const g=goals(m);body=`<div class="sheet"><span class="stamp ${g[role]?'ok':'no'}">${g[role]?tr('Doel gehaald','Goal reached'):tr('Niet gehaald','Not reached')}</span><p>${a.doel}</p></div><div class="feltcard"><strong>${tr(`Veerkrachtscore van de buurt: `,`Neighbourhood resilience score: `)}${avgScore()}</strong><p class="lead" style="margin:0">${tr(`Kijk op het grote scherm voor de eindstand van alle rollen.`,`Look at the big screen for the final result of all roles.`)}</p></div>`;}
  else if(!S.started)body=goal;
  else if(S.phase===0)body=`<div class="feltcard"><h3>${YEARS[S.round]}</h3><p>${tr(`${m.ev} elektrische auto’s en ${m.hp} warmtepompen. Verwachte winterpiek ${rd(m.peak)} kW tegen ${m.cap} kW capaciteit.`,`${m.ev} electric cars and ${m.hp} heat pumps. Expected winter peak ${rd(m.peak)} kW against ${m.cap} kW capacity.`)}</p>${mini}</div>${goal}<p class="lead">${tr(`Zoek de rollen op die je nodig hebt. Investeren kan in de volgende fase.`,`Find the roles you need. You can invest in the next phase.`)}</p>`;
  else if(S.phase===1)body=playerInvest(role,m,mini);
  else if(S.phase===2)body=S.crisis?`<div class="ccard"><div class="art">${icon(CRI[S.crisis])}</div><div class="cb"><h2>${CX[S.crisis].n}</h2><p>${CX[S.crisis].t}</p><div class="score">${S.result.score}</div>${tr(`<p>veerkrachtscore</p>`,`<p>resilience score</p>`)}</div></div><div class="feltcard"><strong>${tr(`Zo hield de buurt stand`,`How the neighbourhood held up`)}</strong>${FN.map((n,i)=>`<div class="row" style="justify-content:space-between"><span>${n}</span><strong>${rd(S.result.avg[i]*100)}%</strong></div>`).join('')}</div>`:'<div class="backs" style="justify-content:center">'+[0,1,2].map(i=>`<div class="back" style="--i:${i}"></div>`).join('')+`</div><div class="feltcard"><strong>${tr('De crisiskaart wordt getrokken','The crisis card is being drawn')}</strong><p>${tr('Kijk naar het grote scherm.','Look at the big screen.')}</p></div>`;
  else if(S.phase===3)body=`<div class="feltcard"><strong>${tr(`Gemiddelde veerkrachtscore: `,`Average resilience score: `)}${avgScore()}</strong>${mini}</div>${goal}`;
  else body=`${tr(`<h3>Reflectie</h3>`,`<h3>Reflection</h3>`)}<ol class="q">${questions().map(q=>`<li style="font-size:16px">${q}</li>`).join('')}</ol>`;
  P.innerHTML=head+`<div class="pb">${body}</div>`;
}
function handCard(x,btn){return`<div class="gcard has-coin" style="--c:${col(x.o)}"><div class="band">${icon(ACTI[x.id])}<strong>${x.n}</strong>${coinv(x.c)}</div><div class="body"><p>${x.eff}</p>${lateNote(x)}${btn}</div></div>`;}
const restTxt=r=>r>0?tr(`Nog <strong style="color:var(--card-ink)">${r} k€</strong> moeten andere rollen toezeggen.`,`Other roles still need to pledge <strong style="color:var(--card-ink)">${r} k€</strong>.`):tr('Jij betaalt alles zelf.','You pay for everything yourself.');
function playerInvest(role,m,mini){
  if(S.crisis)return`<div class="feltcard"><p>${tr('Investeren is gesloten voor deze ronde.','Investing is closed for this round.')}</p></div>`;
  const mine=Object.entries(props).filter(([,p])=>p&&p.by===uid&&AX[p.act]);
  const asks=Object.entries(props).filter(([,p])=>p&&!p.status&&AX[p.act]&&p.by!==uid).sort((a,b)=>(AX[b[1].act].o===role)-(AX[a[1].act].o===role));
  let h='';
  if(asks.length)h+=`<h3>${tr('Op tafel','On the table')} <small>${asks.length}</small></h3>${asks.map(([pid,p])=>{
    const x=AX[p.act],pl=pledges(p,pid),tot=Math.min(sumv(pl),x.c),mineNow=pl[role]||0,rest=Math.max(0,x.c-tot),isOwner=x.o===role&&p.role!==role;
    const v=(votes[pid]||{})[uid],amt=UI.amt[pid]!=null?UI.amt[pid]:Math.min(S.budgets[role],mineNow||rest);
    const who=Object.entries(pl).filter(([,a])=>a>0).map(([r,a])=>AC[r].n+' '+a).join(' · ')||tr('nog niemand','nobody yet');
    return`<div class="gcard has-coin" style="--c:${col(x.o)}"><div class="band">${icon(ACTI[p.act])}<strong>${x.n}</strong>${coinv(x.c)}</div><div class="body"><p>${tr('Van','From')} ${AC[p.role]?.n||'?'} (${esc(pname(p.by))}). ${x.eff}.</p><div class="prog"><u style="width:${rd(100*tot/x.c)}%"></u></div><p><strong style="color:var(--card-ink)">${tr(`${tot} van ${x.c} k€</strong> toegezegd`,`${tot} of ${x.c} k€</strong> pledged`)}: ${who}.${isOwner?tr(' Jij bent eigenaar: zonder jouw akkoord wordt het niet gebouwd.',' You are the owner: it won’t be built without your agreement.'):''}</p>
    <label class="amt" for="a-${esc(pid)}"><span>${tr(`Jouw bijdrage`,`Your contribution`)}</span><input type="number" inputmode="numeric" min="0" step="5" max="${S.budgets[role]}" id="a-${esc(pid)}" data-a="amt" data-id="${esc(pid)}" value="${amt}"><span class="mute">k€</span></label>
    <div class="row"><button data-a="pledge" data-id="${esc(pid)}" style="background:${typeof v==='number'&&v>=0?'var(--ok)':col(x.o)};color:#fff">${isOwner?tr('Akkoord','Agree'):tr('Toezeggen','Pledge')}${typeof v==='number'&&v>=0?' ('+v+')':''}</button>${isOwner?`<button data-a="reject" data-id="${esc(pid)}" style="background:${v===-1?'var(--red)':'#e9dfcc'};color:${v===-1?'#fff':'var(--card-ink)'}">${tr(`Afwijzen</button>`,`Reject</button>`)}`:''}</div></div></div>`;}).join('')}`;
  if(mine.length)h+=`<h3>${tr(`Jouw voorstellen`,`Your proposals`)}</h3>${mine.map(([pid,p])=>{const x=AX[p.act],tot=Math.min(sumv(pledges(p,pid)),x.c);return`<div class="sheet"><div class="row" style="justify-content:space-between;align-items:center"><strong>${x.n}</strong>${stampFor(p.status)}</div><div class="prog light"><u style="width:${rd(100*tot/x.c)}%"></u></div>${tr(`<p class="mute">${tot} van ${x.c} k€ toegezegd</p>`,`<p class="mute">${tot} of ${x.c} k€ pledged</p>`)}<button data-a="pwithdraw" data-id="${esc(pid)}" style="background:#e9dfcc">${p.status?tr('Weghalen','Remove'):tr('Intrekken','Withdraw')}</button></div>`;}).join('')}`;
  const d=UI.draft;
  if(d){
    const x=AX[d.act],own=Math.min(toInt(d.own),S.budgets[role],x.c),err=stateProblem(d.act)||(toInt(d.own)>S.budgets[role]?tr('meer dan je budget','more than your budget'):''),rest=x.c-own;
    h+=`<div class="gcard has-coin" style="--c:${col(x.o)}"><div class="band">${icon(ACTI[x.id])}<strong>${x.n}</strong>${coinv(x.c)}</div><div class="body"><p>${x.eff}. ${tr('Eigenaar','Owner')}: ${AC[x.o].n}${x.o===role?tr(' (jij)',' (you)'):''}.</p>
    <label class="amt" for="own"><span>${tr(`Wat leg jij in?`,`What do you put in?`)}</span><input type="number" inputmode="numeric" min="0" step="5" max="${Math.min(S.budgets[role],x.c)}" id="own" data-a="own" value="${toInt(d.own)}"><span class="mute">k€</span></label>
    <p><span id="orest">${restTxt(rest)}</span>${x.o!==role?tr(` De ${AC[x.o].n.toLowerCase()} moet akkoord geven.`,` This needs agreement from: ${AC[x.o].n.toLowerCase()}.`):''}</p><span class="warn" id="oerr">${esc(err)}</span><div class="row"><button data-a="psend" id="osend" ${err?'disabled':''}>${tr(`Op tafel leggen`,`Put on the table`)}</button><button data-a="pcancel" style="background:#e9dfcc;color:var(--card-ink)">${tr(`Terug</button>`,`Back</button>`)}</div></div></div>`;
  }else{
    const open=A.filter(x=>S.built[x.id]==null),own=open.filter(x=>x.o===role),other=open.filter(x=>x.o!==role);
    const btn=x=>`<button data-a="pnew" data-id="${x.id}">${tr(`Voorstellen</button>`,`Propose</button>`)}`;
    h+=`<h3>${tr(`Jouw hand <small>veeg voor meer</small>`,`Your hand <small>swipe for more</small>`)}</h3><div class="cards" data-sc="own">${own.map(x=>handCard(x,btn(x))).join('')||`<div class="feltcard">${tr('Alles van jouw rol is gebouwd.','Everything for your role has been built.')}</div>`}</div>
    <details class="others" ${UI.others?'open':''}><summary class="lead" style="min-height:44px;display:flex;align-items:center;cursor:pointer;margin:0">${tr(`Maatregelen van andere rollen`,`Measures of other roles`)} (${other.length})</summary><div class="cards" data-sc="other">${other.map(x=>handCard(x,btn(x))).join('')}</div></details>`;
  }
  const built=S.order.map(id=>AX[id].n);
  return h+`<div class="feltcard"><strong>${tr(`Al gebouwd`,`Already built`)}</strong><p class="lead" style="margin:0">${built.length?built.join(', '):tr('Nog niets.','Nothing yet.')}</p>${mini}</div>`;
}

/* ---------- startpagina ---------- */
const games=()=>{let l=[];try{l=JSON.parse(store.get('vb-games')||'[]');}catch(e){}if(!Array.isArray(l))l=[];const c=store.get('vb-last');if(c&&!l.some(g=>g?.c===c))l.unshift({c,n:'',t:0});return l.filter(g=>g&&/^[A-Z0-9]{1,6}$/.test(g.c));};
function addGame(c,n){const l=games(),o=l.find(g=>g.c===c);store.set('vb-games',JSON.stringify([{c,n:n||o?.n||'',t:o?.t||Date.now()},...l.filter(g=>g.c!==c)]));}
let delAsk='';
async function delGame(c){
  if(delAsk!==c){delAsk=c;renderHome();return;}delAsk='';
  try{await fdb.ref('vbGames/'+c).remove();}catch(e){toast(tr('Wissen mislukt: ','Deleting failed: ')+(e?.code||'error'));renderHome();return;}
  store.set('vb-games',JSON.stringify(games().filter(g=>g.c!==c)));if(store.get('vb-last')===c)store.set('vb-last','');toast(tr('Spel gewist','Game deleted'));renderHome();
}
function renderHome(noFb,msg){
  homeArgs=[noFb,msg];show('home');const m0=msg&&typeof msg==='object'?msg[LANG]:msg;const L=noFb?[]:games(),gn=$('#gn')?.value||'';
  $('#home').innerHTML=`<div class="title"><h1>${tr('Veerkrachtige Buurt','Resilient Neighbourhood')}</h1><p>${tr(`Ontwerp samen een buurt die crises doorstaat`,`Design a neighbourhood together that withstands crises`)}</p></div><div class="wrap">${m0?`<p class="msg">${esc(m0)}</p>`:''}<div class="home">
  <div class="sheet">${tr(`<h2>Meedoen</h2><p class="mute">Vul de spelcode in die op het grote scherm staat.</p>`,`<h2>Join</h2><p class="mute">Enter the game code shown on the big screen.</p>`)}<form id="codef" style="display:grid;gap:10px"><input type="text" id="cd" maxlength="6" autocapitalize="characters" placeholder="${tr('Spelcode','Game code')}" ${noFb?'disabled':''}><button class="go" type="submit" ${noFb?'disabled':''}>${tr('Aan tafel','Join the table')}</button></form></div>
  <div class="sheet">${tr(`<h2>Spelleider</h2><p class="mute">Start een spel en laat spelers de QR-code scannen. Gebruik steeds dezelfde browser.</p>`,`<h2>Game leader</h2><p class="mute">Start a game and have players scan the QR code. Always use the same browser.</p>`)}<label for="gn">${tr(`<strong>Naam van de groep</strong> (mag leeg blijven)`,`<strong>Group name</strong> (optional)`)}</label><input type="text" id="gn" maxlength="30" autocomplete="off" value="${esc(gn)}" ${noFb?'disabled':''}><button class="go" data-a="newgame" ${noFb?'disabled':''}>${tr(`Nieuw spel starten`,`Start new game`)}</button>${L.length?`<strong>${tr(`Mijn spellen in deze browser`,`My games in this browser`)}</strong><div class="games">${L.map(g=>`<div><button data-a="goto" data-id="${g.c}">${g.c}${g.n?' · '+esc(g.n):''}${g.t?' · '+new Date(g.t).toLocaleDateString(tr('nl-NL','en-GB'),{day:'numeric',month:'short'}):''}</button><button data-a="delgame" data-id="${g.c}" aria-label="${tr(`Wis spel `,`Delete game `)}${g.c}">${delAsk===g.c?tr('Zeker?','Sure?'):tr('Wis','Delete')}</button></div>`).join('')}</div><p class="mute">${tr(`Wissen verwijdert namen, voorstellen en scores uit de database.`,`Deleting removes names, proposals and scores from the database.`)}</p>`:''}<strong>${tr(`Zonder telefoons, op één scherm`,`Without phones, on one screen`)}</strong><div class="row"><button data-a="offline" data-id="" style="background:#e9dfcc">${tr(`4 rondes</button>`,`4 rounds</button>`)}<button data-a="offline" data-id="kort" style="background:#e9dfcc">${tr(`2 rondes</button>`,`2 rounds</button>`)}</div><p><a href="handleiding.html"${tr(`>Docentenhandleiding<`,`>Teacher guide<`)}/a></p>${noFb?`<p class="warn">${tr('Firebase is niet ingesteld. Vul config.js in (zie README) of speel op één scherm.','Firebase is not set up. Fill in config.js (see README) or play on one screen.')}</p>`:''}</div></div></div>`;
}
const ALPH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
async function newGame(){
  const label=($('#gn')?.value||'').trim().slice(0,30);
  for(let i=0;i<6;i++){
    const c=Array.from({length:4},()=>ALPH[Math.floor(Math.random()*ALPH.length)]).join('');
    try{await fdb.ref('vbOwners/'+c).set(uid);await fdb.ref('vbGames/'+c+'/state').set(JSON.parse(JSON.stringify({...fresh(),label})));store.set('vb-last',c);addGame(c,label);location.search='?spel='+c;return;}
    catch(e){if(i===5)toast(tr('Spel aanmaken mislukt: ','Creating game failed: ')+(e?.code||'error'));}
  }
}
function join(name){
  joined=true;store.set('vb-name',name);store.set('vb-name-'+code,name);
  const ref=G.child('players/'+uid);ref.onDisconnect().update({on:false});
  ref.update({name,on:true}).catch(e=>{joined=false;toast(tr('Meedoen mislukt: ','Joining failed: ')+(e?.code||'error'));render();});
  render();
}

/* ---------- acties ---------- */
function keepFocus(fn){const a=document.activeElement,id=a&&a.id,v=a&&a.value,sc={};document.querySelectorAll('[data-sc]').forEach(e=>sc[e.dataset.sc]=e.scrollLeft);fn();document.querySelectorAll('[data-sc]').forEach(e=>{if(sc[e.dataset.sc])e.scrollLeft=sc[e.dataset.sc];});if(id){const n=document.getElementById(id);if(n&&n!==a){n.focus();try{if(n.type==='number'&&v!=null)n.value=v;}catch(e){}}}}
function render(){try{keepFocus(render0);}catch(e){console.error(e);toast(tr('Weergavefout: ','Display error: ')+(e?.message||e)+tr('. Herlaad de pagina met Ctrl+Shift+R.','. Reload the page with Ctrl+Shift+R.'));}}
function render0(){
  if(!S)return;
  if(teacher){if(online&&!S.started){show('lobby');renderLobby();}else{show('game');renderGame();}}
  else{show('player');renderPlayer();}
}
function playCrisis(id){
  const m=M(S),c=CX[id];S.crisis=id;S.deck=S.deck.filter(x=>x!==id);if(!S.deck.length)S.deck=CR.map(c=>c.id);
  S.result=run(c,m);animated=false;
  S.history.push({round:S.round,c:id,score:S.result.score,rec:S.result.rec,ruimte:m.ruimte,auto:m.auto,social:m.social,mob:S.result.avg[3]});
}
function teacherAction(a,id,b){
  if(a==='start'){S.started=true;S.phase=0;}
  else if(a==='mode')S.mode=b.dataset.m;
  else if(a==='cyc'){const ids=ACTORS.map(x=>x.id),order=S.mode==='auto'?ids:[null].concat(ids),cur=order.indexOf(S.roles[id]||null),nx=order[(cur+1)%order.length];if(nx){S.roles[id]=nx;if(players[id]?.pick)S.picked[id]=players[id].pick;}else{delete S.roles[id];delete S.picked[id];if(players[id]?.pick){delete players[id].pick;G.child('players/'+id+'/pick').remove();}}}
  else if(a==='kick'){delete S.roles[id];G.child('players/'+id).remove();}
  else if(a==='rotate'){Object.keys(S.roles).forEach(u=>{const i=ACTORS.findIndex(x=>x.id===S.roles[u]);S.roles[u]=ACTORS[(i+1)%ACTORS.length].id;if(players[u]?.pick)S.picked[u]=players[u].pick;});toast(tr('Iedereen schuift één rol door','Everyone moves on one role'));}
  else if(a==='phase'){S.phase=+b.dataset.i;S.timer=null;}
  else if(a==='format'){if(S.started)return;const f=fresh(b.dataset.f);S.format=f.format;S.round=f.round;S.budgets=f.budgets;}
  else if(a==='tset')S.timer={end:now()+60000*+b.dataset.m};
  else if(a==='tpause'){if(!S.timer)return;S.timer=S.timer.end?{left:Math.max(0,S.timer.end-now())}:{end:now()+(S.timer.left||0)};}
  else if(a==='tstop')S.timer=null;
  else if(a==='next'){
    S.timer=null;
    if(S.phase<4)S.phase++;
    else if(!lastRound()){S.round=fmt().seq[ridx()+1];S.phase=0;S.crisis=null;S.result=null;UI.open=null;ACTORS.forEach(x=>S.budgets[x.id]+=x.b*fmt().k);if(online){G.child('props').remove();G.child('votes').remove();}}
    else S.done=true;
    window.scrollTo({top:0,behavior:'smooth'});
  }
  else if(a==='show'){UI.shown[id]=!UI.shown[id];render();return;}
  else if(a==='open'){UI.open=id;UI.fund={[AX[id].o]:Math.min(AX[id].c,S.budgets[AX[id].o])};render();return;}
  else if(a==='close'){UI.open=null;render();return;}
  else if(a==='build'){const sh={};Object.keys(UI.fund).forEach(k=>sh[k]=toInt(UI.fund[k]));if(buyProblem(id,sh))return;buy(id,sh);UI.open=null;}
  else if(a==='undo'){const last=S.buys.filter(x=>x.round===S.round).pop();if(last){Object.entries(last.shares).forEach(([k,v])=>S.budgets[k]+=v);delete S.built[last.id];S.order=S.order.filter(x=>x!==last.id);S.buys.splice(S.buys.lastIndexOf(last),1);if(last.pid&&online&&props[last.pid])G.child('props/'+last.pid).update({status:'teruggedraaid',sh:null});}}
  else if(a==='draw')playCrisis(S.deck[Math.floor(Math.random()*S.deck.length)]);
  else if(a==='pick')playCrisis(id);
  else if(a==='pforce'){const p=props[id];if(!p)return;const sh=fitShares(p.act,pledges(p,id)),err=buyProblem(p.act,sh);if(err){toast(tr('Kan niet: ','Not possible: ')+err);return;}handled.add(id);const got=buy(p.act,sh,id);G.child('props/'+id).update({status:'gebouwd',sh:got});}
  else if(a==='pdel'){handled.add(id);G.child('props/'+id).remove();G.child('votes/'+id).remove();return;}
  else if(a==='reset'){
    if(!UI.armed){UI.armed=true;renderTop();return;}UI.armed=false;
    if(online){location.search='';return;}
    S=fresh(S.format);S.started=true;
  }
  else return;
  assign();save();render();
}
function playerAction(a,id,b){
  if(a==='goal'){UI.goal=!UI.goal;}
  else if(a==='pickrole')G.child('players/'+uid+'/pick').set(id);
  else if(a==='pnew'){const r=S.roles[uid];UI.draft={act:id,own:Math.min(AX[id].c,S.budgets[r]||0,AX[id].o===r?AX[id].c:Math.round(AX[id].c/2/5)*5)};}
  else if(a==='pcancel')UI.draft=null;
  else if(a==='psend'){const d=UI.draft;if(!d)return;const r=S.roles[uid],own=Math.min(toInt(d.own),S.budgets[r],AX[d.act].c);
    const pid=uid+'-'+Date.now().toString(36);
    G.child('props/'+pid).set({by:uid,role:r,act:d.act,own,ts:firebase.database.ServerValue.TIMESTAMP}).then(()=>toast(tr('Voorstel ligt op tafel','Proposal is on the table'))).catch(()=>toast(tr('Versturen mislukt','Sending failed')));
    UI.draft=null;}
  else if(a==='pwithdraw'){G.child('props/'+id).remove().catch(()=>toast(tr('Weghalen mislukt','Removing failed')));}
  else if(a==='pledge'){const r=S.roles[uid],v=Math.min(toInt(UI.amt[id]!=null?UI.amt[id]:document.getElementById('a-'+id)?.value),S.budgets[r]);G.child('votes/'+id+'/'+uid).set(v).then(()=>toast(v+tr(' k€ toegezegd',' k€ pledged'))).catch(()=>toast(tr('Toezeggen mislukt. Zijn de Firebase-regels bijgewerkt?','Pledging failed. Have the Firebase rules been updated?')));}
  else if(a==='reject'){G.child('votes/'+id+'/'+uid).set(-1).catch(()=>toast(tr('Afwijzen mislukt. Zijn de Firebase-regels bijgewerkt?','Rejecting failed. Have the Firebase rules been updated?')));}
  else return;
  keepFocus(renderPlayer);
}
document.addEventListener('click',e=>{
  const lb=e.target.closest('[data-lang]');if(lb){setLang(lb.dataset.lang);return;}
  const b=e.target.closest('[data-a]');if(!b||b.disabled)return;
  const a=b.dataset.a,id=b.dataset.id;
  if(a==='newgame'){newGame();return;}
  if(a==='goto'){location.search='?spel='+id;return;}
  if(a==='offline'){location.search=id==='kort'?'?offline=kort':'?offline';return;}
  if(a==='delgame'){delGame(id);return;}
  if(a!=='reset')UI.armed=false;
  if(teacher)teacherAction(a,id,b);else playerAction(a,id,b);
});
document.addEventListener('input',e=>{
  const t=e.target;if(!t.dataset)return;
  if(t.dataset.a==='fund'&&UI.open){UI.fund[t.dataset.id]=toInt(t.value);const x=AX[UI.open],err=buyProblem(UI.open,UI.fund);$('#fsum').textContent=sumv(UI.fund)+tr(' van ',' of ')+x.c+' k€';$('#ferr').textContent=err;$('#fbuild').disabled=!!err;}
  if(t.dataset.a==='amt'){UI.amt[t.dataset.id]=toInt(t.value);}
  if(t.dataset.a==='own'&&UI.draft){UI.draft.own=toInt(t.value);const r=S.roles[uid],x=AX[UI.draft.act],own=Math.min(UI.draft.own,x.c),err=stateProblem(UI.draft.act)||(UI.draft.own>S.budgets[r]?tr('meer dan je budget','more than your budget'):UI.draft.own>x.c?tr('meer dan de kosten','more than the cost'):'');$('#orest').innerHTML=restTxt(x.c-own);$('#oerr').textContent=err;$('#osend').disabled=!!err;}
});
document.addEventListener('toggle',e=>{if(e.target.classList?.contains('players'))UI.pm=e.target.open;if(e.target.classList?.contains('others'))UI.others=e.target.open;},true);
document.addEventListener('submit',e=>{
  e.preventDefault();
  if(e.target.id==='codef'){const c=($('#cd').value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(c)location.search='?spel='+c;}
  if(e.target.id==='joinf'){const n=($('#nm').value||'').trim().slice(0,24);if(n)join(n);}
});

/* ---------- opstarten ---------- */
async function boot(){
  if(offline){teacher=true;const f=qs.get('offline')==='kort'?'kort':'standaard';let v=null;try{v=JSON.parse(store.get(f==='kort'?'vb-offline-kort':'vb-offline'));}catch(e){}S=norm(v||fresh(f));S.started=true;render();return;}
  const cfg=window.FIREBASE_CONFIG;
  if(!window.firebase||!cfg||!cfg.apiKey||/VUL|YOUR/i.test(cfg.apiKey)){renderHome(true);return;}
  try{firebase.initializeApp(cfg);fdb=firebase.database();await firebase.auth().signInAnonymously();uid=firebase.auth().currentUser.uid;online=true;}
  catch(e){const c=e?.code||'error';renderHome(true,{nl:`Verbinden met Firebase mislukt (${c}). Staat anoniem inloggen aan?`,en:`Connecting to Firebase failed (${c}). Is anonymous sign-in enabled?`});return;}
  fdb.ref('.info/serverTimeOffset').on('value',s=>{offset=s.val()||0;});
  if(!code){renderHome();return;}
  const owner=(await fdb.ref('vbOwners/'+code).get().catch(()=>null))?.val();
  if(!owner){renderHome(false,{nl:`Spel ${code} bestaat niet. Controleer de code.`,en:`Game ${code} does not exist. Check the code.`});return;}
  teacher=owner===uid&&!qs.has('speler');G=fdb.ref('vbGames/'+code);
  if(teacher){
    store.set('vb-last',code);addGame(code);
    const snap=await G.child('state').get();S=norm(snap.val());
    G.child('players').on('value',s=>{players=s.val()||{};assign();processProps();render();});
    G.child('props').on('value',s=>{props=s.val()||{};processProps();render();});
    G.child('votes').on('value',s=>{votes=s.val()||{};processProps();render();});
    render();
  }else{
    G.child('state').on('value',s=>{S=norm(s.val());render();});
    G.child('players').on('value',s=>{players=s.val()||{};render();});
    G.child('props').on('value',s=>{props=s.val()||{};render();});
    G.child('votes').on('value',s=>{votes=s.val()||{};render();});
    const nm=store.get('vb-name-'+code);if(nm)join(nm);
    fdb.ref('.info/connected').on('value',s=>{if(s.val()&&joined)G.child('players/'+uid).update({on:true}).catch(()=>{});});
  }
}
boot();
}
