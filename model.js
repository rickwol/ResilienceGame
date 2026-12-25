// Rekenmodel van Veerkrachtige Buurt: rollen, maatregelen, crises en de uursimulatie.
// Pas hier budgetten, kosten en effecten aan.
const cl=x=>Math.max(0,Math.min(1,x));
const rd=x=>Math.round(x);
const YEARS=[2026,2030,2035,2040],EV=[60,140,240,320],HP=[40,120,220,300];
const PH=['Onderhandelen','Investeren','Stresstest','Score','Reflectie'];
// Lesvormen: welke rondes je speelt (index in YEARS) en hoeveel keer het budget per gespeelde ronde
const FORMATS={standaard:{n:'4 rondes',d:'± 2 uur',seq:[0,1,2,3],k:1},kort:{n:'2 rondes',d:'± 1 uur, 2030 en 2040, dubbel budget per ronde',seq:[1,3],k:2}};
// Deel van de buurtbatterij (kWh) dat bij eilandbedrijf voor kritieke zorg gereserveerd blijft
const CARE=600;
const WT=[.3,.25,.25,.2],FN=['Zorg','Kwetsbare bewoners','Huishoudens','Mobiliteit en bedrijven'];
const ACTORS=[
{id:'bew',n:'Bewoners',col:'#e07a2f',b:90,belang:'Lage energielasten, comfort en weinig gedoe.',doel:'In 2040: energiearmoederisico hoogstens 15% en draagvlak minstens 50.'},
{id:'corp',n:'Woningcorporatie',col:'#8a4fd0',b:160,belang:'Verduurzamen binnen de huurgrenzen.',doel:'Alle corporatieflats geïsoleerd vóór 2035.'},
{id:'gem',n:'Gemeente',col:'#2340d0',b:120,belang:'Wijkaanpak, openbare ruimte en kwetsbare inwoners.',doel:'Sociale veerkracht minstens 80% en minstens één groen veld behouden.'},
{id:'net',n:'Netbeheerder',col:'#0f8a8a',b:150,belang:'Betrouwbaar net en congestie voorkomen.',doel:'In geen enkele stresstest negatieve netruimte.'},
{id:'coop',n:'Energiecoöperatie',col:'#b88a00',b:60,belang:'Lokaal eigendom en energie delen.',doel:'Minstens 600 kWp zon in de buurt én energiedelen actief.'},
{id:'ond',n:'Ondernemer',col:'#5b6b7a',b:70,belang:'Leveringszekerheid en laadplek voor de vloot.',doel:'Mobiliteit gemiddeld minstens 70% overeind in alle stresstests.'},
{id:'zorg',n:'Zorginstelling',col:'#d0335a',b:70,belang:'Kritieke zorg mag nooit uitvallen.',doel:'In 2040 minstens 24 uur autonoom, zonder dieselaggregaat. Tip: je redt dit niet alleen, zoek de gemeente en de netbeheerder op.'}];
const A=[
{id:'pv_part',o:'bew',n:'Zon-pv op koopwoningen',c:160,eff:'+400 kWp zon',d:0,p:0},
{id:'iso_part',o:'bew',n:'Collectieve isolatie koopwoningen',c:240,eff:'Warmtepomppiek −10%, energiearmoede −5 pp',d:3,p:0},
{id:'slim',o:'bew',n:'Slim laden thuis via aggregator',c:40,eff:'+50% van de EV’s laadt slim',d:0,p:0},
{id:'thuisbat',o:'bew',n:'Thuisbatterijen met back-up (60×)',c:300,eff:'600 kWh / 300 kW, 60 huizen houden stroom',d:0,p:0},
{id:'pv_corp',o:'corp',n:'Zon-pv op corporatieflats',c:130,eff:'+300 kWp zon, lagere huurlasten',d:2,p:0},
{id:'iso_corp',o:'corp',n:'Isolatie corporatieflats',c:420,eff:'Warmtepomppiek −15%, energiearmoede −12 pp',d:4,p:0},
{id:'buffer',o:'corp',n:'Warmtebuffers bij warmtepompen',c:110,eff:'Warmtepomppiek −20%, koeling bij hitte',d:0,p:0},
{id:'buurtbat',o:'gem',n:'Buurtbatterij 1 MWh',c:450,eff:'1000 kWh / 500 kW, kost een groen veld. Met eilandbedrijf blijft 600 kWh gereserveerd voor zorg',d:-4,p:1},
{id:'laadplein',o:'gem',n:'Laadplein met slim laden',c:150,eff:'+20% van de EV’s laadt slim, kost een groen veld',d:-2,p:1},
{id:'warmeplek',o:'gem',n:'Warme plek in buurthuis',c:120,eff:'Opvang voor kwetsbaren; bij netuitval alleen met eilandbedrijf',d:4,p:0},
{id:'netverz',o:'net',n:'Extra middenspanningsruimte',c:360,eff:'+630 kW, klaar na één ronde, kost een groen veld',d:-3,p:1,delay:1},
{id:'island',o:'net',n:'Microgrid-schakelaar (eilandbedrijf)',c:200,eff:'Zon en batterijen blijven werken bij netuitval',d:0,p:0},
{id:'ring',o:'net',n:'Tweede voeding (ringnet)',c:300,eff:'Uitvalduur gehalveerd, MSR-storing snel omgeschakeld',d:0,p:0},
{id:'flex',o:'net',n:'Lokale flexmarkt',c:60,eff:'Batterijen en V2G volledig inzetbaar tegen de piek',d:0,p:0},
{id:'pv_bedr',o:'coop',n:'Zon op bedrijfsdak (coöperatief)',c:110,eff:'+250 kWp zon',d:2,p:0},
{id:'delen',o:'coop',n:'Energiedelen in de buurt',c:30,eff:'Energiearmoede −6 pp; vereist zon in de buurt',d:3,p:0,req:'pv'},
{id:'lokaal',o:'coop',n:'Lokale sturing zonder cloud',c:50,eff:'Slim laden en batterijen blijven werken bij cyberaanval',d:0,p:0},
{id:'v2g',o:'ond',n:'V2G-bestelbussen (20×)',c:200,eff:'600 kWh / 220 kW, vloot blijft rijden',d:0,p:0},
{id:'zorgbat',o:'zorg',n:'Batterij met zon voor zorgcentrum',c:180,eff:'400 kWh voor kritieke zorg (40 kW)',d:1,p:0},
{id:'diesel',o:'zorg',n:'Dieselnoodaggregaat',c:60,eff:'72 uur zorg gegarandeerd; CO₂ en geluid',d:-4,p:0}];
const AX=Object.fromEntries(A.map(a=>[a.id,a])),AC=Object.fromEntries(ACTORS.map(a=>[a.id,a]));
const isPk=hod=>hod>=17&&hod<=21;
const sunAt=hod=>hod>=8&&hod<=17?Math.sin(Math.PI*(hod-8)/9):0;

function outage(m,D,outH,season,start){
  const st=start==null?18:start,h=m.h;
  const Emax=m.island?(h.buurtbat?900-CARE:0)+(h.v2g?300:0):0;let cE=m.island&&h.buurtbat?CARE:0;
  let E=Emax,zE=h.zorgbat?400:0,hE=h.thuisbat?540:0;const pvf=season==='zomer'?0.7:0.12;const res=[];
  for(let t=0;t<D;t++){
    if(t>=outH){res.push([1,1,1,1]);continue;}
    const sun=sunAt((t+st)%24);
    if(h.zorgbat)zE=Math.min(400,zE+40*pvf*sun);
    let av=E+(m.island?m.pv*pvf*sun*0.9:0),a1=0;
    if(h.diesel&&t<72)a1=1;
    else if(zE>=40){zE-=40;a1=1;}
    else if(cE>=40){cE-=40;a1=1;}
    else if(m.island&&av>=40){av-=40;a1=1;}
    else if(m.island&&av>0){a1=av/40;av=0;}
    let warm=false;
    if(h.warmeplek&&m.island&&av>=15){av-=15;warm=true;}
    let a3=0;
    if(m.island&&av>0){const u=Math.min(av,150);a3=u/150;av-=u;}
    if(hE>=30){hE-=30;a3=Math.min(1,a3+0.2);}
    E=Math.min(Emax,av);
    res.push([a1,warm?1:a3*0.6,a3,h.v2g?0.4:0]);
  }
  return res;
}
function shed(m,load,cap){
  const o=load-cap;if(o<=0)return[1,1,1,1];
  const s=o/load;if(s>0.3)return null;
  const a3=cl(1-s*1.6);return[1,m.h.warmeplek?1:a3,a3,cl(1-s*2.5)];
}
const trip=m=>[(m.h.zorgbat||m.h.diesel)?1:0,0,m.h.thuisbat?0.2:0,0];
const rep=(n,row)=>Array.from({length:n},()=>row.slice());
const CR=[
{id:'uitval',n:'Netuitval in de winter',dur:72,t:'Een storing in het hoogspanningsnet legt de wijk 48 uur plat (met ringnet 24 uur). Het is 2 °C.',q:'Waarom levert zon-pv niets bij netuitval zonder eilandbedrijf?',
 sim:m=>outage(m,72,m.h.ring?24:48,'winter')},
{id:'flaute',n:'Dunkelflaute en koudegolf',dur:120,t:'Vijf dagen nauwelijks zon en wind bij −8 °C. Alle warmtepompen draaien vol en de avondpiek stijgt 15%.',q:'Wat is het verschil tussen vermogen (kW) en energie (kWh) van een batterij tijdens vijf koude dagen?',
 sim:m=>{const r=[];for(let t=0;t<120;t++){const hod=t%24,pk=isPk(hod);r.push(shed(m,(pk?m.peak:m.peak*0.68)*1.15,m.cap+(pk?m.supportPeak:0))||trip(m));}return r;}},
{id:'congestie',n:'Aansluitstop door congestie',dur:168,t:'De netbeheerder kondigt een wachtrij aan. Zonder netruimte komen er geen laadpalen, warmtepompen of bedrijfsaansluitingen bij.',q:'Wat werkt sneller: netverzwaring of flexibiliteit? En wie betaalt welke oplossing?',
 sim:m=>{const d=-m.ruimte;if(d<=0)return rep(168,[1,1,1,1]);const a3=Math.max(0.4,1-d/700);return rep(168,[1,m.h.warmeplek?1:a3,a3,Math.max(0,1-d/250)]);}},
{id:'prijs',n:'Prijspiek',dur:168,t:'Een gascrisis drijft de stroomprijs een week lang naar €0,80 per kWh. Wie geen eigen opwek of isolatie heeft, voelt het direct.',q:'Wie in de buurt is het kwetsbaarst voor hoge prijzen, en welke maatregel beschermt juist hen?',
 sim:m=>{const k=m.risk/100;return rep(168,[1,m.h.warmeplek?0.9:cl(1-k*2.4),cl(1-k*1.4),0.9]);}},
{id:'hitte',n:'Hittegolf',dur:72,t:'Drie dagen 35 °C. Zon-pv levert maximaal terug, de spanning loopt op en kwetsbare bewoners hebben koeling nodig.',q:'Is te veel zon een probleem van de netbeheerder of van de buurt?',
 sim:m=>{const r=[];for(let t=0;t<72;t++){const hod=t%24,ex=m.pv*0.85*sunAt(hod)-300-(m.batKW+m.ev*m.smart*0.6)-m.cap*0.35,a3=ex>0?Math.max(0.6,1-ex/1000):1,heat=hod>=12&&hod<=20;r.push([heat&&!(m.h.buffer||m.h.zorgbat)?0.85:1,Math.min(heat?(m.h.warmeplek?1:0.75):1,a3),a3,1]);}return r;}},
{id:'cyber',n:'Cyberaanval op aggregator',dur:48,t:'Het cloudplatform dat slim laden en batterijen aanstuurt valt uit. Alle auto’s laden ineens tegelijk op vol vermogen.',q:'Maakt slimme sturing de buurt kwetsbaarder? Hoe voorkom je een single point of failure?',
 sim:m=>{const cen=m.h.slim||m.h.laadplein||m.h.flex;if(!cen||m.h.lokaal)return rep(48,[1,1,1,1]);const tH=m.peakU>m.cap*1.15?6:0,o=tH?outage(m,6,6,'winter'):[],r=[];for(let t=0;t<48;t++){if(t<tH){r.push(o[t]);continue;}const hod=(t+18)%24;r.push(shed(m,isPk(hod)?m.peakU:m.peakU*0.68,m.cap)||trip(m));}return r;}},
{id:'water',n:'Wateroverlast in MSR-A',dur:72,t:'Een wolkbreuk zet de noordelijke middenspanningsruimte onder water. De helft van de wijk zit zonder stroom tot er is omgeschakeld.',q:'Welke rol speelt redundantie in het net zelf, los van opwek en opslag?',
 sim:m=>{const r=[],t1=m.h.ring?2:12,cap2=m.h.ring?m.cap:m.cap-400,isl=m.island&&(m.h.buurtbat||m.h.v2g);for(let t=0;t<72;t++){const hod=(t+6)%24;if(t<t1){r.push([(m.h.zorgbat||m.h.diesel||isl)?1:0,m.h.warmeplek&&isl?1:0.5,isl?0.75:0.5,0.5]);continue;}const pk=isPk(hod);r.push(shed(m,(pk?m.peak:m.peak*0.68)*0.9,cap2+(pk?m.supportPeak:0))||trip(m));}return r;}}];
const CX=Object.fromEntries(CR.map(c=>[c.id,c]));
const GEN=['Welke investering hielp het meest tegen deze crisis, en wie betaalde ervoor?','Welke actor had er het meeste last van? Was die verdeling eerlijk?','Welke afspraak tussen actoren had de schade kunnen beperken?'];

function M(st){
  const r=st.round,h={};
  A.forEach(a=>{h[a.id]=st.built[a.id]!=null&&r>=st.built[a.id]+(a.delay||0);});
  const pv=400*h.pv_part+300*h.pv_corp+250*h.pv_bedr;
  const smart=Math.min(1,0.1+0.5*h.slim+0.2*h.laadplein);
  const ev=EV[r],hp=HP[r],evRaw=ev*1.65,evPeak=ev*(smart*0.4+(1-smart)*1.65);
  const isoF=1-0.10*h.iso_part-0.15*h.iso_corp,hpRaw=hp*1.75*isoF,hpPeak=hpRaw*(h.buffer?0.8:1);
  const peak=450+evPeak+hpPeak,peakU=450+evRaw+hpRaw,cap=800+630*h.netverz;
  const batKW=500*h.buurtbat+300*h.thuisbat+220*h.v2g;
  const support=h.flex?batKW:0.4*(500*h.buurtbat+300*h.thuisbat);
  const store=1000*h.buurtbat+600*h.thuisbat+(h.flex?600*h.v2g:0);
  const supportPeak=Math.min(support,store*0.9/5);
  let draag=70,plots=0;Object.keys(st.built).forEach(id=>{draag+=AX[id].d;plots+=AX[id].p;});
  const m={r,h,pv,smart,ev,hp,evRaw,evPeak,hpPeak,peak,peakU,cap,batKW,support,supportPeak,island:h.island,
    ruimte:rd(cap+support-peak),flexKW:rd(evRaw-evPeak+support+hpRaw-hpPeak),
    risk:Math.max(3,30-12*h.iso_corp-5*h.iso_part-(h.delen&&pv>0?6:0)-3*h.pv_corp),
    social:Math.min(100,(h.warmeplek?(h.island?85:50):15)+6*h.iso_corp+4*h.delen),
    draag,green:3-plots,co2:rd(100-pv/30-12*h.iso_corp-6*h.iso_part+10*h.diesel),
    red:[1,pv>0,h.buurtbat||h.thuisbat||h.zorgbat,h.v2g,h.diesel,h.ring,h.island].filter(Boolean).length};
  const o=outage(m,168,168,'winter'),au=o.findIndex(x=>x[0]<1);m.auto=au<0?168:au;
  return m;
}
function run(c,m){
  const rows=c.sim(m).map(a=>a.map(cl)),f=rows.map(a=>a.reduce((s,v,i)=>s+WT[i]*v,0));
  const loss=f.reduce((s,v)=>s+(1-v),0);let rec=0;f.forEach((v,i)=>{if(v<0.995)rec=i+1;});
  const avg=[0,1,2,3].map(i=>rows.reduce((s,a)=>s+a[i],0)/rows.length);
  return{f:f.map(v=>Math.round(v*1000)/1000),dur:c.dur,score:rd(100*(1-loss/c.dur)),rec,avg};
}

