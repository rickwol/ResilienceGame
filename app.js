// Veerkrachtige Buurt: docentscherm (beamer), telefoonscherm per rol en Firebase-koppeling.
{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k){try{return localStorage.getItem(k);}catch(e){return null;}},set(k,v){try{localStorage.setItem(k,v);}catch(e){}}};
const qs=new URLSearchParams(location.search);
let code=(qs.get('spel')||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const offline=qs.has('offline');
let S=null,teacher=false,online=false,uid=null,fdb=null,G=null,joined=false,saving=Promise.resolve();
let players={},props={},votes={};
const UI={shown:{},open:null,fund:{},goal:false,draft:null,armed:false};
let animated=false;const handled=new Set();

function fresh(){const b={};ACTORS.forEach(a=>b[a.id]=a.b);return{started:false,mode:'auto',roles:{},round:0,phase:0,budgets:b,built:{},order:[],crisis:null,result:null,deck:CR.map(c=>c.id),history:[],buys:[],done:false};}
function norm(s){
  const f=fresh();s=s&&typeof s==='object'?s:{};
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
  if(online&&teacher){const clean=JSON.parse(JSON.stringify(S));saving=saving.then(()=>G.child('state').set(clean)).catch(e=>toast('Opslaan mislukt: '+(e?.code||e?.message||'fout')));}
  else store.set('vb-offline',JSON.stringify(S));
}
const totalBudget=()=>Object.values(S.budgets).reduce((a,b)=>a+b,0);
const hasPv=()=>['pv_part','pv_corp','pv_bedr'].some(id=>S.built[id]!=null);
const joinUrl=()=>location.origin+location.pathname+'?spel='+code;
const rolePlayers=r=>Object.keys(S.roles).filter(u=>S.roles[u]===r&&players[u]);
const pname=u=>players[u]?.name||'Speler';
const dotc=r=>`<span class="dot" style="background:${AC[r]?.col||'var(--line)'}"></span>`;
function show(v){['home','lobby','game','player'].forEach(id=>{$('#'+id).hidden=id!==v;});}

/* ---------- regels voor voorstellen en kopen ---------- */
const reqRoles=p=>[...new Set([AX[p.act].o].concat(p.co||[]))];
function roleAgrees(p,pid,r){
  if(p.role===r)return'ja';
  const mem=rolePlayers(r);if(!mem.length)return'ja';
  const vs=votes[pid]||{};
  if(mem.some(u=>vs[u]==='nee'))return'nee';
  if(mem.some(u=>vs[u]==='ja'))return'ja';
  return'wacht';
}
function buyProblem(act,funders){
  const x=AX[act],share=Math.ceil(x.c/funders.length),m=M(S);
  if(S.built[act]!=null)return'al gebouwd';
  if(S.crisis||S.phase!==1||!S.started||S.done)return'investeren is nu gesloten';
  const short=funders.filter(r=>S.budgets[r]<share);
  if(short.length)return'te weinig budget bij '+short.map(r=>AC[r].n).join(', ');
  if(x.p&&m.green<1)return'geen groen veld meer vrij';
  if(x.req==='pv'&&!hasPv())return'eerst zon-pv in de buurt nodig';
  return'';
}
function buy(act,funders){
  const x=AX[act],share=Math.ceil(x.c/funders.length),shares={};
  funders.forEach(r=>{S.budgets[r]-=share;shares[r]=share;});
  S.built[act]=S.round;S.order.push(act);S.buys.push({id:act,shares,round:S.round});
}
function processProps(){
  if(!teacher||!online||!S)return;let changed=false;
  for(const[pid,p]of Object.entries(props)){
    if(!p||!AX[p.act]||p.status||handled.has(pid))continue;
    const st=reqRoles(p).map(r=>roleAgrees(p,pid,r));
    if(st.includes('nee')){handled.add(pid);G.child('props/'+pid+'/status').set('afgewezen');continue;}
    if(st.every(v=>v==='ja')){
      handled.add(pid);const err=buyProblem(p.act,reqRoles(p));
      if(err){G.child('props/'+pid+'/status').set(err);continue;}
      buy(p.act,reqRoles(p));changed=true;G.child('props/'+pid+'/status').set('gebouwd');
    }
  }
  if(changed){save();}
}
function assign(){
  if(!teacher||!online||!S)return;let ch=false;
  Object.keys(S.roles).forEach(u=>{if(!players[u]){delete S.roles[u];ch=true;}});
  const ids=Object.keys(players),max=Math.max(1,Math.ceil(ids.length/ACTORS.length));
  const cnt=r=>Object.values(S.roles).filter(x=>x===r).length;
  ids.forEach(u=>{
    const p=players[u];
    if(S.mode==='auto'&&!S.roles[u]){S.roles[u]=ACTORS.reduce((b,a)=>cnt(a.id)<cnt(b)?a.id:b,ACTORS[0].id);ch=true;}
    if(S.mode==='kies'&&p.pick&&AC[p.pick]&&S.roles[u]!==p.pick&&cnt(p.pick)<max){S.roles[u]=p.pick;ch=true;}
  });
  if(ch)save();
}

/* ---------- kaart en meters (docentscherm) ---------- */
function drawMap(m,av){
  const R=(x,y,w,h,f,ex)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${ex||''}/>`;
  const B=id=>S.built[id]!=null,g=[];
  g.push(`<defs><pattern id="pv" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#2340d0"/><path d="M0 4H8M4 0V8" stroke="#9fb1ff" stroke-width="1"/></pattern><pattern id="wip" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#ffc414"/><rect width="4" height="8" fill="#132030"/></pattern></defs>`);
  g.push(R(0,0,600,360,'var(--ground)'),R(0,166,600,28,'var(--street)'),R(386,0,28,360,'var(--street)'));
  g.push(`<path d="M566 52V180H10M400 180V350M566 300V180" fill="none" stroke="#ffc414" stroke-width="3"/>`);
  if(B('ring'))g.push(`<path d="M590 36V316" fill="none" stroke="var(--blue)" stroke-width="3" stroke-dasharray="8 6"/>`);
  const GP=[[260,208,110,52],[430,112,100,44],[540,212,46,64]];
  GP.forEach(p=>g.push(R(p[0],p[1],p[2],p[3],'var(--grass)','rx="6"')));
  const sh=(x,y,w,h)=>R(x+4,y+4,w,h,'rgba(0,0,0,.18)','rx="3"');
  const dark=(x,y,w,h,a)=>av&&a<0.98?R(x-2,y-2,w+4,h+4,'#081020',`opacity="${((1-a)*0.75).toFixed(2)}" rx="4"`):'';
  [20,140,260].forEach(x=>{g.push(sh(x,24,100,64),R(x,24,100,64,'light-dark(#7d8995,#56616d)','rx="3"'+(B('iso_corp')?' stroke="#fff" stroke-width="4"':'')));if(B('pv_corp'))g.push(R(x+10,32,80,30,'url(#pv)'));if(B('buffer'))g.push(`<circle cx="${x+86}" cy="76" r="7" fill="#e8eef5" stroke="#2340d0" stroke-width="2"/>`);});
  const houses=[];for(let i=0;i<6;i++)houses.push([20+i*57,104]);for(let i=0;i<4;i++)houses.push([20+i*57,208]);
  houses.forEach(([x,y],i)=>{g.push(sh(x,y,52,48),R(x,y,52,48,'light-dark(#b9573f,#8e4535)','rx="3"'+(B('iso_part')?' stroke="#fff" stroke-width="3"':'')));if(B('pv_part'))g.push(R(x+6,y+6,40,18,'url(#pv)'));if(B('thuisbat')&&i%2===0)g.push(R(x+38,y+32,10,12,'#ffc414','rx="2"'));if(B('slim'))g.push(R(x+4,y+34,8,10,'#2340d0','rx="2"'));});
  g.push(sh(20,282,160,62),R(20,282,160,62,'light-dark(#a3adb7,#4a5560)','rx="3"'));
  if(B('pv_bedr'))g.push(R(30,290,90,26,'url(#pv)'));
  if(B('v2g'))[0,1,2].forEach(i=>g.push(R(128,288+i*18,40,13,'#f4f6f8','rx="3" stroke="#2340d0" stroke-width="2"')));
  g.push(R(200,282,170,62,'var(--street)','rx="3"'));for(let i=0;i<6;i++)g.push(R(206+i*27,288,22,50,'none','stroke="var(--line)" stroke-width="1.5"'));
  g.push(sh(430,20,110,82),R(430,20,110,82,'light-dark(#f3d9de,#5a2a35)','rx="3"'),`<path d="M479 38h12v12h12v12h-12v12h-12v-12h-12v-12h12z" fill="#d0335a"/>`);
  if(B('zorgbat'))g.push(R(502,76,32,20,'#132030','rx="2"'),R(502,76,32,5,'#ffc414'));
  if(B('diesel'))g.push(R(436,76,26,20,'#6b7682','rx="2"'),`<circle cx="446" cy="68" r="5" fill="#9aa4ae" opacity=".7"/><circle cx="452" cy="60" r="4" fill="#9aa4ae" opacity=".5"/>`);
  if(B('warmeplek'))g.push(R(424,204,112,74,'none','rx="8" stroke="#ffc414" stroke-width="6"'));
  g.push(sh(430,210,100,62),R(430,210,100,62,'light-dark(#f4e3b5,#5a4a22)','rx="3"'));
  g.push(sh(430,290,100,54),R(430,290,100,54,'light-dark(#cfe0ef,#2a3d50)','rx="3"'));
  S.order.filter(id=>AX[id].p).forEach((id,i)=>{const p=GP[i];if(!p)return;const[x,y,w,h]=p;g.push(R(x,y,w,h,'light-dark(#c9ced3,#38424f)','rx="6"'));
    if(id==='buurtbat')g.push(R(x+w/2-24,y+h/2-14,48,28,'#132030','rx="3"'),R(x+w/2-24,y+h/2-14,48,6,'#ffc414'));
    if(id==='laadplein'){for(let k=0;k<Math.floor(w/22);k++)g.push(R(x+6+k*22,y+8,14,22,'#2340d0','rx="3"'),R(x+10+k*22,y+h-12,6,8,'#ffc414'));}
    if(id==='netverz')g.push(R(x+w/2-16,y+h/2-16,32,32,m.h[id]?'#2340d0':'url(#wip)','rx="3"'));});
  [[550,20],[550,300]].forEach(([x,y])=>{g.push(R(x,y,32,32,'#2340d0','rx="3"'),`<path d="M${x+18} ${y+5}l-9 13h7l-3 10 10-14h-7z" fill="#ffc414"/>`);if(B('island'))g.push(`<circle cx="${x+16}" cy="${y+16}" r="25" fill="none" stroke="#ffc414" stroke-width="3" stroke-dasharray="5 4"/>`);});
  if(av)g.push(dark(20,24,340,64,av[2]),dark(20,104,334,48,av[2]),dark(20,208,220,48,av[2]),dark(430,20,110,82,av[0]),dark(430,210,100,62,av[1]),dark(20,282,350,62,av[3]),dark(430,290,100,54,av[3]));
  const L=(x,y,t)=>`<text class="lbl" x="${x}" y="${y}">${t}</text>`;
  g.push(L(24,18,'Corporatieflats'),L(24,162,'Koopwoningen'),L(434,116,'Zorgcentrum'),L(434,206,'Buurthuis'),L(434,286,'Supermarkt'),L(24,278,'Bedrijven'),L(204,278,'Parkeren'),L(520,66,'MSR-A'),L(520,346,'MSR-B'));
  $('#map').innerHTML=g.join('');
}
function renderTop(){
  $('#sub').textContent=S.done?'Eindstand na vier rondes':`Ronde ${S.round+1} van 4 · ${YEARS[S.round]} · ${PH[S.phase]}${online?' · spelcode '+code:''}`;
  $('#years').innerHTML=YEARS.map((y,i)=>`<span class="${i===S.round&&!S.done?'on':i<S.round||S.done?'past':''}">${y}</span>`).join('');
  $('#steps').innerHTML=S.done?'':PH.map((p,i)=>`<button data-a="phase" data-i="${i}" class="${i===S.phase?'on':''}">${i+1} ${p}</button>`).join('');
  const nx=$('#next');nx.style.display=S.done?'none':'';
  nx.textContent=S.phase<4?`Naar ${PH[S.phase+1].toLowerCase()}`:S.round<3?`Naar ${YEARS[S.round+1]}`:'Naar eindstand';
  $('#reset').textContent=UI.armed?'Zeker? Klik nogmaals':'Nieuw spel';
}
function renderMeters(m){
  const last=S.history.find(x=>x.round===S.round);
  const rows=[
    ['Autonomie zorg',m.auto>=168?'7+ dagen':m.auto+' uur',cl(m.auto/72),m.auto>=24,'Uren dat het zorgcentrum draait bij netuitval'],
    ['Netruimte',(m.ruimte>0?'+':'')+m.ruimte+' kW',cl((m.ruimte+600)/1200),m.ruimte>=0,`Winterpiek ${rd(m.peak)} kW tegen ${m.cap} kW capaciteit`],
    ['Flexibiliteit',m.flexKW+' kW',cl(m.flexKW/900),m.flexKW>=300,'Verschuifbaar via laden, batterijen en warmte'],
    ['Redundantie',m.red+' van 7',m.red/7,m.red>=4,'Verschillende bronnen en voedingsroutes'],
    ['Hersteltijd',last?last.rec+' uur':'nog niet getest',last?cl(1-last.rec/72):0,last?last.rec<=12:null,last?'Laatste stresstest':'Volgt uit de stresstest van deze ronde'],
    ['Sociale veerkracht',m.social+'%',m.social/100,m.social>=80,'Kwetsbare bewoners met een warme plek']];
  $('#meters').innerHTML=rows.map(r=>`<div class="meter ${r[3]===null?'':r[3]?'good':'bad'}"><b>${r[0]}</b><span class="v">${r[1]}</span><div class="bar"><i style="width:${rd(r[2]*100)}%"></i></div><span class="h">${r[4]}</span></div>`).join('');
  $('#side').innerHTML=[['Budget over',totalBudget()+' k€'],['Draagvlak',m.draag],['Groene velden',m.green+' van 3'],['CO₂-index',m.co2+' (2026 = 100)'],['Energiearmoede',m.risk+'%']].map(x=>`<div><strong>${x[1]}</strong>${x[0]}</div>`).join('');
  const chips=S.order.map(id=>{const wip=!m.h[id];return`<span class="chip ${wip?'wip':''}">${dotc(AX[id].o)}${AX[id].n}${wip?' (in aanbouw)':''}</span>`;});
  $('#legend').innerHTML=chips.length?chips.join(''):'Nog niets gebouwd. Elke investering verschijnt op de kaart.';
}

/* ---------- fasepanelen (docentscherm) ---------- */
function pOnder(m){
  const wip=S.order.filter(id=>!m.h[id]);
  return`<header><div><h2>${YEARS[S.round]}: wie wil wat?</h2><p class="lead">Dit jaar rijden er ${m.ev} elektrische auto’s en hebben ${m.hp} van de 300 woningen een warmtepomp. Verwachte winterpiek: ${rd(m.peak)} kW tegen ${m.cap} kW netcapaciteit${wip.length?'. In aanbouw: '+wip.map(id=>AX[id].n).join(', '):''}. Elke rol bespreekt wat ze deze ronde wil bereiken en met wie ze moet samenwerken.</p></div></header>
  <div class="grid">${ACTORS.map(a=>{const mem=online?rolePlayers(a.id).map(pname):[];return`<div class="card"><div class="top2"><h3 style="display:flex;gap:8px;align-items:center">${dotc(a.id)}${a.n}</h3><span class="cost">${S.budgets[a.id]} k€</span></div><small>${a.belang}</small>${online?`<small>${mem.length?esc(mem.join(', ')):'Geen spelers: de spelleider beslist'}</small>`:`<div class="secret"><span class="${UI.shown[a.id]?'':'blur'}">${a.doel}</span></div><button data-a="show" data-id="${a.id}">${UI.shown[a.id]?'Verberg doel':'Toon verborgen doel'}</button>`}</div>`;}).join('')}</div>`;
}
function propRow(pid,p){
  const fs=reqRoles(p),share=Math.ceil(AX[p.act].c/fs.length);
  const chips=fs.map(r=>{const v=roleAgrees(p,pid,r);return`<span class="tag ${v==='ja'?'y':v==='nee'?'n':'w'}">${AC[r].n}: ${v==='ja'?'akkoord':v==='nee'?'nee':'wacht'}</span>`;}).join('');
  return`<div class="prop"><div><strong>${AX[p.act].n}</strong> <span class="small">voorgesteld door ${esc(pname(p.by))} (${AC[p.role]?.n||'?'}) · ${share} k€ per financier</span><div class="who" style="margin-top:4px">${chips}${p.status?`<span class="tag ${p.status==='gebouwd'?'y':'n'}">${esc(p.status)}</span>`:''}</div></div>
  <div style="display:flex;gap:6px">${p.status?'':`<button data-a="pforce" data-id="${esc(pid)}">Nu uitvoeren</button>`}<button data-a="pdel" data-id="${esc(pid)}">Verwijderen</button></div></div>`;
}
function pInvest(m){
  const locked=!!S.crisis,cur=S.buys.filter(b=>b.round===S.round);
  const pl=online?Object.entries(props).filter(([,p])=>p&&AX[p.act]).sort((a,b)=>(a[1].ts||0)-(b[1].ts||0)):[];
  let h=`<header><div><h2>Investeren</h2><p class="lead">${locked?'De stresstest is gespeeld; investeren kan weer in de volgende ronde.':online?'Spelers doen voorstellen op hun telefoon. Zodra elke financierende rol akkoord geeft, wordt de maatregel gebouwd. Rollen zonder spelers stemmen automatisch in; als spelleider kun je ook hieronder zelf kopen.':'Elke maatregel heeft een eigenaar. Anderen kunnen meebetalen; de kosten worden gelijk verdeeld over de financiers. Budget dat over blijft, schuift door.'}</p></div>${cur.length&&!locked?'<button data-a="undo">Laatste aankoop terugdraaien</button>':''}</header>`;
  if(online)h+=`<h3 style="margin-bottom:8px">Voorstellen van spelers</h3><div class="props">${pl.length?pl.map(([pid,p])=>propRow(pid,p)).join(''):'<p class="small">Nog geen voorstellen.</p>'}</div>`;
  ACTORS.forEach(a=>{
    h+=`<div class="actor"><h3>${dotc(a.id)}${a.n} <span class="b">${S.budgets[a.id]} k€ beschikbaar</span></h3><div class="grid" style="margin-top:10px">`;
    A.filter(x=>x.o===a.id).forEach(x=>{
      const b=S.built[x.id];let st='',body='';
      if(b!=null)st=m.h[x.id]?`<span class="state">Gebouwd in ${YEARS[b]}</span>`:`<span class="state wip">In aanbouw, klaar in ${YEARS[b+(x.delay||0)]}</span>`;
      if(b==null&&!locked){
        if(UI.open===x.id){
          const fs=Object.keys(UI.fund).filter(k=>UI.fund[k]),err=buyProblem(x.id,fs);
          body=`<div class="fund">${ACTORS.map(f=>`<label><input type="checkbox" id="f-${x.id}-${f.id}" data-a="fund" data-id="${f.id}" ${UI.fund[f.id]?'checked':''} ${f.id===x.o?'disabled':''}>${f.n} <span class="small">(${S.budgets[f.id]} k€)</span></label>`).join('')}
          <small>Per financier: ${Math.ceil(x.c/fs.length)} k€</small>${err?`<span class="warn">${esc(err)}</span>`:''}
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-a="build" data-id="${x.id}" ${err?'disabled':''}>Bouwen</button><button data-a="close">Annuleren</button></div></div>`;
        }else body=`<button data-a="open" data-id="${x.id}">Financieren</button>`;
      }
      h+=`<div class="card"><div class="top2"><strong>${x.n}</strong><span class="cost">${x.c} k€</span></div><small>${x.eff}${x.d?` · draagvlak ${x.d>0?'+':''}${x.d}`:''}</small>${st}${body}</div>`;
    });
    h+='</div></div>';
  });
  return h;
}
function pStress(){
  if(!S.crisis)return`<header><div><h2>Stresstest</h2><p class="lead">Trek een crisiskaart, of kies er zelf een. De buurt zoals hij nu is gebouwd wordt uur voor uur doorgerekend.</p></div></header>
    <button class="pri" data-a="draw">Trek een crisiskaart</button><p class="note">Of kies zelf:</p><div class="deck">${S.deck.map(id=>`<button data-a="pick" data-id="${id}">${CX[id].n}</button>`).join('')}</div>`;
  const c=CX[S.crisis],r=S.result;
  return`<div class="crisis"><div class="ccard"><h2>${c.n}</h2><p>${c.t}</p><div><div class="big">${r.score}</div>veerkrachtscore van 100</div><p>Hersteltijd: <strong>${r.rec} uur</strong> van ${c.dur}</p></div>
  <div><h3>Functionaliteit van de buurt tijdens de crisis</h3><p class="lead" style="margin-bottom:8px">Het rode vlak is de resilience triangle: functieverlies × duur. Hoe kleiner, hoe veerkrachtiger.</p><div class="fig"><svg id="chart"></svg></div>
  <div class="fbars">${FN.map((n,i)=>`<div><span>${n}</span><div class="bar"><i style="width:${rd(r.avg[i]*100)}%;background:${r.avg[i]<0.7?'var(--red)':'var(--blue)'}"></i></div><em>${rd(r.avg[i]*100)}%</em></div>`).join('')}</div></div></div>`;
}
function histTable(){
  if(!S.history.length)return'<p class="lead">Nog geen stresstests gespeeld.</p>';
  return`<div class="scroll"><table><thead><tr><th>Jaar</th><th>Crisis</th><th class="n">Score</th><th class="n">Hersteltijd</th><th class="n">Netruimte</th><th class="n">Autonomie zorg</th><th class="n">Sociaal</th></tr></thead><tbody>${S.history.map(x=>`<tr><td>${YEARS[x.round]}</td><td>${CX[x.c].n}</td><td class="n"><strong>${x.score}</strong></td><td class="n">${x.rec} u</td><td class="n">${x.ruimte} kW</td><td class="n">${x.auto>=168?'7+ d':x.auto+' u'}</td><td class="n">${x.social}%</td></tr>`).join('')}</tbody></table></div>`;
}
const avgScore=()=>S.history.length?rd(S.history.reduce((s,x)=>s+x.score,0)/S.history.length):0;
function pScore(){return`<header><div><h2>Score na ${YEARS[S.round]}</h2><p class="lead">${S.history.length?`Gemiddelde veerkrachtscore tot nu toe: <strong>${avgScore()}</strong>. Kijk ook naar de prijs ervan: draagvlak, groen en CO₂ staan naast de kaart.`:'Speel eerst de stresstest om deze ronde te scoren.'}</p></div></header>${histTable()}`;}
const questions=()=>(S.crisis?[CX[S.crisis].q]:[]).concat(GEN);
function pReflect(){return`<header><div><h2>Reflectie</h2><p class="lead">Neem vijf minuten voor deze vragen voordat de volgende ronde begint.${online?' Spelers zien de vragen ook op hun telefoon.':''}</p></div></header><ol class="q">${questions().map(q=>`<li>${q}</li>`).join('')}</ol>`;}
function goals(m){const H=S.history;return{
  bew:m.risk<=15&&m.draag>=50,corp:S.built.iso_corp!=null&&S.built.iso_corp<=1,gem:m.social>=80&&m.green>=1,
  net:H.length>0&&H.every(x=>x.ruimte>=0),coop:m.pv>=600&&!!m.h.delen,
  ond:H.length>0&&H.reduce((s,x)=>s+x.mob,0)/H.length>=0.7,zorg:m.auto>=24&&!m.h.diesel};}
function pFinal(m){
  const g=goals(m),n=Object.values(g).filter(Boolean).length;
  return`<header><div><h2>Eindstand: veerkrachtscore ${avgScore()}</h2><p class="lead">${n} van de 7 rollen haalden hun verborgen doel. Bespreek: had de buurt veerkrachtiger kunnen zijn als iemand een eigen doel had losgelaten?</p></div></header>
  <div class="grid" style="margin-bottom:20px">${ACTORS.map(a=>`<div class="card"><div class="gl"><strong>${a.n}</strong><span class="tag ${g[a.id]?'y':'n'}">${g[a.id]?'Gehaald':'Niet gehaald'}</span></div><small>${a.doel}</small></div>`).join('')}</div>${histTable()}`;
}
function drawChart(){
  const s=document.getElementById('chart');if(!s||!S.result)return;
  const W=s.clientWidth,H=s.clientHeight;if(!W||!H)return;
  const{f,dur}=S.result,ml=44,mr=12,mt=12,mb=30,x=t=>ml+(W-ml-mr)*t/dur,y=v=>mt+(H-mt-mb)*(1-v);
  let pts='';f.forEach((v,t)=>{pts+=`L${x(t).toFixed(1)} ${y(v).toFixed(1)}L${x(t+1).toFixed(1)} ${y(v).toFixed(1)}`;});
  const step=W<520?24:12;let ax='';
  [0,0.5,1].forEach(v=>{ax+=`<line x1="${ml}" x2="${W-mr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${ml-6}" y="${y(v)+4}" text-anchor="end">${v*100}%</text>`;});
  for(let t=0;t<=dur;t+=step)ax+=`<text x="${x(t)}" y="${H-8}" text-anchor="middle">${t}${t===0?'':' u'}</text>`;
  s.innerHTML=`${ax}<path d="M${x(0)} ${y(1)}${pts}L${x(dur)} ${y(1)}Z" fill="var(--red)" opacity=".22"/><path class="${animated?'':'ln'}" d="M${pts.slice(1)}" fill="none" stroke="var(--blue)" stroke-width="2.5"/>`;
  animated=true;
}
const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>drawChart()):null;

/* ---------- spelers en rollen (docent) ---------- */
function playerList(){
  const ids=Object.keys(players).sort((a,b)=>pname(a).localeCompare(pname(b)));
  const max=Math.max(1,Math.ceil(ids.length/ACTORS.length));
  const modes=[['auto','Automatisch verdelen'],['kies','Spelers kiezen zelf'],['hand','Ik verdeel zelf']];
  return`<div class="hd"><div><h2>Spelers en rollen</h2><p class="lead">${ids.length} speler${ids.length===1?'':'s'}${S.mode==='kies'?` · maximaal ${max} per rol`:''}. Tik op een rol om die te wisselen.</p></div><button data-a="rotate" ${ids.length?'':'disabled'}>Rollen rouleren</button></div>
  <div class="seg">${modes.map(([k,t])=>`<button data-a="mode" data-m="${k}" class="${S.mode===k?'on':''}">${t}</button>`).join('')}</div>
  <div class="counts">${ACTORS.map(a=>`<span class="chip">${dotc(a.id)}${a.n} ${rolePlayers(a.id).length}</span>`).join('')}</div>
  <div class="plist">${ids.map(u=>{const r=S.roles[u],p=players[u];return`<div class="pl"><span class="dot" style="background:${p.on?'var(--ok)':'var(--line)'}"></span><b>${esc(pname(u))}</b><button class="rb" data-a="cyc" data-id="${esc(u)}">${r?dotc(r)+AC[r].n:S.mode==='kies'&&p.pick?'kiest '+esc(AC[p.pick]?.n||''):'geen rol'}</button><button class="x" data-a="kick" data-id="${esc(u)}" aria-label="Verwijder ${esc(pname(u))}">×</button></div>`;}).join('')||'<p class="small">Nog niemand binnen. Laat spelers de QR-code scannen.</p>'}</div>`;
}
let qrDone='';
function renderLobby(){
  $('#lobbyList').innerHTML=playerList();
  $('#codeBig').textContent=code;$('#joinUrl').textContent=joinUrl();
  if(qrDone!==code&&window.QRCode){$('#qr').innerHTML='';try{new QRCode($('#qr'),{text:joinUrl(),width:240,height:240,correctLevel:QRCode.CorrectLevel.M});qrDone=code;}catch(e){}}
}

function renderGame(){
  const m=M(S);renderTop();renderMeters(m);
  drawMap(m,S.phase>=2&&S.result&&!S.done?S.result.avg:null);
  $('#phase').innerHTML=S.done?pFinal(m):[pOnder,pInvest,pStress,pScore,pReflect][S.phase](m);
  $('#pmgr').innerHTML=online?`<details class="players" ${UI.pm?'open':''}><summary>Spelers en rollen (${Object.keys(players).length}) · meedoen met code ${esc(code)}</summary>${playerList()}<p class="small" style="margin-top:10px;overflow-wrap:anywhere">Later instappen: ${esc(joinUrl())}</p></details>`:'';
  const c=document.getElementById('chart');if(c){if(ro){ro.disconnect();ro.observe(c);}drawChart();}
}

/* ---------- telefoonscherm ---------- */
function statusTag(s){return`<span class="tag ${s==='gebouwd'?'y':s?'n':'w'}">${esc(s||'wacht op akkoord')}</span>`;}
function renderPlayer(){
  const P=$('#player');P.style.removeProperty('--rc');
  if(!S){P.innerHTML='<div class="pb"><p>Verbinden…</p></div>';return;}
  if(!joined){
    P.innerHTML=`<div class="ph"><h1>Veerkrachtige Buurt</h1><p class="meta">Spel ${esc(code)}</p></div><form class="pb" id="joinf"><label for="nm"><strong>Je naam</strong></label><input type="text" id="nm" maxlength="24" autocomplete="name" required value="${esc(store.get('vb-name')||'')}"><button class="pri" type="submit">Meedoen</button></form>`;return;
  }
  const role=S.roles[uid];
  if(!role){
    if(S.mode==='kies'){
      const n=Object.keys(players).length,max=Math.max(1,Math.ceil(n/ACTORS.length)),pick=players[uid]?.pick;
      P.innerHTML=`<div class="ph"><h1>Kies je rol</h1><p class="meta">Maximaal ${max} spelers per rol</p></div><div class="pb"><div class="alist">${ACTORS.map(a=>{const c=rolePlayers(a.id).length,full=c>=max;return`<button data-a="pickrole" data-id="${a.id}" ${full?'disabled':''}><span>${dotc(a.id)} ${a.n}<br><small>${a.belang}</small></span><span class="tag ${pick===a.id?'y':'w'}">${pick===a.id?'gekozen':full?'vol':c+' / '+max}</span></button>`;}).join('')}</div></div>`;
    }else P.innerHTML=`<div class="ph"><h1>Welkom, ${esc(players[uid]?.name||'')}</h1><p class="meta">Spel ${esc(code)}</p></div><div class="pb"><p>De spelleider verdeelt de rollen. Je rol verschijnt hier vanzelf.</p></div>`;
    return;
  }
  const a=AC[role],m=M(S),team=rolePlayers(role).filter(u=>u!==uid).map(pname);
  P.style.setProperty('--rc',a.col);
  const head=`<div class="ph"><p class="meta">${S.done?'Eindstand':S.started?`Ronde ${S.round+1} · ${YEARS[S.round]} · ${PH[S.phase]}`:'Het spel begint zo'}</p><h1>${a.n}</h1><div class="bud">${S.budgets[role]} k€</div><p class="meta">budget${team.length?' · met '+esc(team.join(', ')):''}</p></div>`;
  const goal=`<div class="card"><strong>Jouw belang</strong><p>${a.belang}</p><strong>Verborgen doel</strong><div class="secret"><span class="${UI.goal?'':'blur'}">${a.doel}</span></div><button data-a="goal">${UI.goal?'Verberg':'Toon mijn doel'}</button></div>`;
  const mini=`<div class="mini"><div><strong>${(m.ruimte>0?'+':'')+m.ruimte} kW</strong>netruimte</div><div><strong>${m.auto>=168?'7+ d':m.auto+' u'}</strong>autonomie zorg</div><div><strong>${m.social}%</strong>sociaal</div></div>`;
  let body='';
  if(S.done){const g=goals(m);body=`<div class="card"><div class="gl"><strong>Jouw doel</strong><span class="tag ${g[role]?'y':'n'}">${g[role]?'Gehaald':'Niet gehaald'}</span></div><p>${a.doel}</p></div><div class="card"><strong>Veerkrachtscore van de buurt: ${avgScore()}</strong><small>Kijk op het grote scherm voor de eindstand van alle rollen.</small></div>`;}
  else if(!S.started)body=goal;
  else if(S.phase===0)body=`<div class="card"><strong>${YEARS[S.round]}</strong><p>${m.ev} elektrische auto’s en ${m.hp} warmtepompen. Verwachte winterpiek ${rd(m.peak)} kW tegen ${m.cap} kW capaciteit.</p>${mini}</div>${goal}<p class="small">Zoek de rollen op die je nodig hebt. Investeren kan in de volgende fase.</p>`;
  else if(S.phase===1)body=playerInvest(role,m);
  else if(S.phase===2)body=S.crisis?`<div class="ccard"><h2>${CX[S.crisis].n}</h2><p>${CX[S.crisis].t}</p><div><div class="big">${S.result.score}</div>veerkrachtscore</div></div><div class="card"><strong>Zo hield de buurt stand</strong>${FN.map((n,i)=>`<div class="gl"><span>${n}</span><strong>${rd(S.result.avg[i]*100)}%</strong></div>`).join('')}</div>`:'<div class="card"><strong>De stresstest komt eraan</strong><p>Kijk naar het grote scherm.</p></div>';
  else if(S.phase===3)body=`<div class="card"><strong>Gemiddelde veerkrachtscore: ${avgScore()}</strong>${mini}</div>${goal}`;
  else body=`<div class="card"><strong>Reflectie</strong><ol class="q" style="font-size:16px">${questions().map(q=>`<li>${q}</li>`).join('')}</ol></div>`;
  P.innerHTML=head+`<div class="pb">${body}</div>`;
}
function playerInvest(role,m){
  if(S.crisis)return'<div class="card"><p>Investeren is gesloten voor deze ronde.</p></div>';
  const mine=Object.entries(props).filter(([,p])=>p&&p.by===uid&&AX[p.act]);
  const asks=Object.entries(props).filter(([,p])=>p&&!p.status&&AX[p.act]&&p.role!==role&&reqRoles(p).includes(role));
  let h='';
  if(asks.length)h+=`<div class="card"><strong>Voorstellen voor jouw rol</strong>${asks.map(([pid,p])=>{const fs=reqRoles(p),share=Math.ceil(AX[p.act].c/fs.length),v=(votes[pid]||{})[uid];return`<div style="border-top:1px solid var(--line);padding-top:8px;display:grid;gap:6px"><strong>${AX[p.act].n}</strong><small>Van ${AC[p.role]?.n||'?'} (${esc(pname(p.by))}). Samen met ${fs.filter(r=>r!==role).map(r=>AC[r].n).join(', ')||'niemand'}. Jouw deel: ${share} k€. ${AX[p.act].eff}.</small><div class="row2"><button class="${v==='ja'?'pri':''}" data-a="vote" data-id="${esc(pid)}" data-v="ja">Akkoord</button><button class="${v==='nee'?'pri':''}" data-a="vote" data-id="${esc(pid)}" data-v="nee">Nee</button></div></div>`;}).join('')}</div>`;
  if(mine.length)h+=`<div class="card"><strong>Jouw voorstellen</strong>${mine.map(([pid,p])=>`<div class="gl" style="border-top:1px solid var(--line);padding-top:8px"><span>${AX[p.act].n}</span>${statusTag(p.status)}</div><button data-a="pwithdraw" data-id="${esc(pid)}">${p.status?'Weghalen':'Intrekken'}</button>`).join('')}</div>`;
  const d=UI.draft;
  if(d){
    const x=AX[d.act],fs=[...new Set([x.o].concat(Object.keys(d.co).filter(k=>d.co[k])))],share=Math.ceil(x.c/fs.length);const err=buyProblem(d.act,fs);
    h+=`<div class="card"><strong>${x.n}</strong><small>${x.eff}. Kosten ${x.c} k€, eigenaar: ${AC[x.o].n}.</small><strong>Wie betaalt mee?</strong><div class="fund">${ACTORS.map(f=>`<label><input type="checkbox" id="c-${f.id}" data-a="co" data-id="${f.id}" ${f.id===x.o||d.co[f.id]?'checked':''} ${f.id===x.o?'disabled':''}>${f.n} <span class="small">(${S.budgets[f.id]} k€)</span></label>`).join('')}</div><small>Per financier: ${share} k€. Elke financierende rol moet akkoord geven.</small>${err?`<span class="warn">${esc(err)}</span>`:''}<div class="row2"><button class="pri" data-a="psend" ${err?'disabled':''}>Voorstel sturen</button><button data-a="pcancel">Annuleren</button></div></div>`;
  }else{
    const open=A.filter(x=>S.built[x.id]==null);
    const own=open.filter(x=>x.o===role),other=open.filter(x=>x.o!==role);
    const btn=x=>`<button data-a="pnew" data-id="${x.id}"><span>${x.n}<br><small>${x.eff}</small></span><span class="cost">${x.c} k€</span></button>`;
    h+=`<div class="card"><strong>Doe een voorstel</strong><small>Eigen maatregelen</small><div class="alist">${own.map(btn).join('')||'<small>Alles van jouw rol is gebouwd.</small>'}</div><details class="others" ${UI.others?'open':''}><summary class="small" style="min-height:44px;display:flex;align-items:center">Maatregelen van andere rollen</summary><div class="alist">${other.map(btn).join('')}</div></details></div>`;
  }
  const built=S.order.map(id=>AX[id].n);
  return h+`<div class="card"><strong>Al gebouwd</strong><small>${built.length?built.join(', '):'Nog niets.'}</small>${mini2(m)}</div>`;
}
const mini2=m=>`<div class="mini"><div><strong>${(m.ruimte>0?'+':'')+m.ruimte} kW</strong>netruimte</div><div><strong>${m.auto>=168?'7+ d':m.auto+' u'}</strong>autonomie zorg</div><div><strong>${m.social}%</strong>sociaal</div></div>`;

/* ---------- startpagina ---------- */
function renderHome(noFb,msg){
  show('home');const last=store.get('vb-last');
  $('#home').innerHTML=`<header class="band top"><div><h1>Veerkrachtige Buurt</h1><p class="sub">Ontwerp samen een buurt die crises doorstaat</p></div></header><div class="band">${msg?`<p class="msg">${esc(msg)}</p>`:''}<div class="home">
  <div class="card"><h2>Meedoen</h2><p>Vul de spelcode in die op het grote scherm staat.</p><form id="codef" style="display:grid;gap:10px"><input type="text" id="cd" maxlength="6" autocapitalize="characters" placeholder="Spelcode" ${noFb?'disabled':''}><button class="pri" type="submit" ${noFb?'disabled':''}>Meedoen</button></form></div>
  <div class="card"><h2>Spelleider</h2><p>Start een spel en laat spelers de QR-code scannen. Gebruik steeds dezelfde browser.</p><button class="pri" data-a="newgame" ${noFb?'disabled':''}>Nieuw spel starten</button>${last&&!noFb?`<button data-a="goto" data-id="${esc(last)}">Terug naar spel ${esc(last)}</button>`:''}<button data-a="offline">Spelen op één scherm, zonder telefoons</button>${noFb?'<p class="warn">Firebase is niet ingesteld. Vul config.js in (zie README) of speel op één scherm.</p>':''}</div></div></div>`;
}
const ALPH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
async function newGame(){
  for(let i=0;i<6;i++){
    const c=Array.from({length:4},()=>ALPH[Math.floor(Math.random()*ALPH.length)]).join('');
    try{await fdb.ref('vbOwners/'+c).set(uid);await fdb.ref('vbGames/'+c+'/state').set(JSON.parse(JSON.stringify(fresh())));store.set('vb-last',c);location.search='?spel='+c;return;}
    catch(e){if(i===5)toast('Spel aanmaken mislukt: '+(e?.code||'fout'));}
  }
}
function join(name){
  joined=true;store.set('vb-name',name);store.set('vb-name-'+code,name);
  const ref=G.child('players/'+uid);ref.onDisconnect().update({on:false});
  ref.update({name,on:true}).catch(e=>{joined=false;toast('Meedoen mislukt: '+(e?.code||'fout'));render();});
  render();
}

/* ---------- acties ---------- */
function render(){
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
  else if(a==='cyc'){const order=[null].concat(ACTORS.map(x=>x.id)),cur=order.indexOf(S.roles[id]||null),nx=order[(cur+1)%order.length];if(nx)S.roles[id]=nx;else delete S.roles[id];}
  else if(a==='kick'){delete S.roles[id];G.child('players/'+id).remove();}
  else if(a==='rotate'){Object.keys(S.roles).forEach(u=>{const i=ACTORS.findIndex(x=>x.id===S.roles[u]);S.roles[u]=ACTORS[(i+1)%ACTORS.length].id;});toast('Iedereen schuift één rol door');}
  else if(a==='phase')S.phase=+b.dataset.i;
  else if(a==='next'){
    if(S.phase<4)S.phase++;
    else if(S.round<3){S.round++;S.phase=0;S.crisis=null;S.result=null;UI.open=null;ACTORS.forEach(x=>S.budgets[x.id]+=x.b);if(online){G.child('props').remove();G.child('votes').remove();}}
    else S.done=true;
    window.scrollTo({top:0,behavior:'smooth'});
  }
  else if(a==='show'){UI.shown[id]=!UI.shown[id];render();return;}
  else if(a==='open'){UI.open=id;UI.fund={[AX[id].o]:true};render();return;}
  else if(a==='close'){UI.open=null;render();return;}
  else if(a==='build'){const fs=Object.keys(UI.fund).filter(k=>UI.fund[k]);if(buyProblem(id,fs))return;buy(id,fs);UI.open=null;}
  else if(a==='undo'){const last=S.buys.filter(x=>x.round===S.round).pop();if(last){Object.entries(last.shares).forEach(([k,v])=>S.budgets[k]+=v);delete S.built[last.id];S.order=S.order.filter(x=>x!==last.id);S.buys.splice(S.buys.lastIndexOf(last),1);}}
  else if(a==='draw')playCrisis(S.deck[Math.floor(Math.random()*S.deck.length)]);
  else if(a==='pick')playCrisis(id);
  else if(a==='pforce'){const p=props[id];if(!p)return;const fs=reqRoles(p),err=buyProblem(p.act,fs);if(err){toast('Kan niet: '+err);return;}handled.add(id);buy(p.act,fs);G.child('props/'+id+'/status').set('gebouwd');}
  else if(a==='pdel'){handled.add(id);G.child('props/'+id).remove();G.child('votes/'+id).remove();return;}
  else if(a==='reset'){
    if(!UI.armed){UI.armed=true;renderTop();return;}UI.armed=false;
    if(online){location.search='';return;}
    S=fresh();S.started=true;
  }
  else return;
  assign();save();render();
}
function playerAction(a,id,b){
  if(a==='goal'){UI.goal=!UI.goal;}
  else if(a==='pickrole')G.child('players/'+uid+'/pick').set(id);
  else if(a==='pnew')UI.draft={act:id,co:{}};
  else if(a==='pcancel')UI.draft=null;
  else if(a==='psend'){const d=UI.draft;if(!d)return;const co=Object.keys(d.co).filter(k=>d.co[k]&&k!==AX[d.act].o);
    const pid=uid+'-'+Date.now().toString(36);
    G.child('props/'+pid).set({by:uid,role:S.roles[uid],act:d.act,co,ts:firebase.database.ServerValue.TIMESTAMP}).then(()=>toast('Voorstel verstuurd')).catch(()=>toast('Versturen mislukt'));
    UI.draft=null;}
  else if(a==='pwithdraw'){G.child('props/'+id).remove().catch(()=>toast('Weghalen mislukt'));}
  else if(a==='vote'){G.child('votes/'+id+'/'+uid).set(b.dataset.v).catch(()=>toast('Stemmen mislukt'));}
  else return;
  renderPlayer();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');if(!b||b.disabled)return;
  const a=b.dataset.a,id=b.dataset.id;
  if(a==='newgame'){newGame();return;}
  if(a==='goto'){location.search='?spel='+id;return;}
  if(a==='offline'){location.search='?offline';return;}
  if(a!=='reset')UI.armed=false;
  if(teacher)teacherAction(a,id,b);else playerAction(a,id,b);
});
document.addEventListener('change',e=>{
  const t=e.target;if(!t.dataset)return;
  if(t.dataset.a==='fund'){UI.fund[t.dataset.id]=t.checked;render();document.getElementById(t.id)?.focus();}
  if(t.dataset.a==='co'&&UI.draft){UI.draft.co[t.dataset.id]=t.checked;renderPlayer();document.getElementById(t.id)?.focus();}
});
document.addEventListener('toggle',e=>{if(e.target.classList?.contains('players'))UI.pm=e.target.open;if(e.target.classList?.contains('others'))UI.others=e.target.open;},true);
document.addEventListener('submit',e=>{
  e.preventDefault();
  if(e.target.id==='codef'){const c=($('#cd').value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(c)location.search='?spel='+c;}
  if(e.target.id==='joinf'){const n=($('#nm').value||'').trim().slice(0,24);if(n)join(n);}
});

/* ---------- opstarten ---------- */
async function boot(){
  if(offline){teacher=true;try{S=norm(JSON.parse(store.get('vb-offline')));}catch(e){S=null;}if(!S)S=norm(fresh());S.started=true;render();return;}
  const cfg=window.FIREBASE_CONFIG;
  if(!window.firebase||!cfg||!cfg.apiKey||/VUL|YOUR/i.test(cfg.apiKey)){renderHome(true);return;}
  try{firebase.initializeApp(cfg);fdb=firebase.database();await firebase.auth().signInAnonymously();uid=firebase.auth().currentUser.uid;online=true;}
  catch(e){renderHome(true,'Verbinden met Firebase mislukt ('+(e?.code||'fout')+'). Staat anoniem inloggen aan?');return;}
  if(!code){renderHome();return;}
  const owner=(await fdb.ref('vbOwners/'+code).get().catch(()=>null))?.val();
  if(!owner){renderHome(false,'Spel '+code+' bestaat niet. Controleer de code.');return;}
  teacher=owner===uid&&!qs.has('speler');G=fdb.ref('vbGames/'+code);
  if(teacher){
    store.set('vb-last',code);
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
