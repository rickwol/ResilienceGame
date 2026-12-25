// Engelse teksten bij model.js. applyLang() wisselt de teksten; getallen en id's blijven in model.js.
const EN={
PH:['Negotiation','Investing','Stress test','Score','Reflection'],
FN:['Care','Vulnerable residents','Households','Mobility and businesses'],
GEN:['Which investment helped most against this crisis, and who paid for it?','Which actor suffered most? Was that distribution fair?','Which agreement between actors could have limited the damage?'],
FORMATS:{standaard:{n:'4 rounds',d:'± 2 hours'},kort:{n:'2 rounds',d:'± 1 hour, 2030 and 2040, double budget per round'}},
ACTORS:{
bew:{n:'Residents',belang:'Low energy bills, comfort and little hassle.',doel:'In 2040: energy poverty risk of at most 15% and support of at least 50.'},
corp:{n:'Housing association',belang:'Making homes sustainable within rent limits.',doel:'All housing association flats insulated before 2035.'},
gem:{n:'Municipality',belang:'Neighbourhood approach, public space and vulnerable residents.',doel:'Social resilience of at least 80% and at least one green space kept.'},
net:{n:'Grid operator',belang:'A reliable grid and preventing congestion.',doel:'No negative grid headroom in any stress test.'},
coop:{n:'Energy cooperative',belang:'Local ownership and energy sharing.',doel:'At least 600 kWp of solar in the neighbourhood and energy sharing active.'},
ond:{n:'Business owner',belang:'Security of supply and charging for the fleet.',doel:'Mobility and businesses at least 85% intact on average across all stress tests.'},
zorg:{n:'Care institution',belang:'Critical care must never fail.',doel:'In 2040 at least 24 hours autonomous, without a diesel generator. Tip: you can’t do this alone, talk to the grid operator, and to the municipality or the business owner.'}},
A:{
pv_part:{n:'Solar PV on private homes',eff:'+400 kWp solar'},
iso_part:{n:'Collective insulation of private homes',eff:'Heat pump peak −10%, energy poverty −5 pp'},
slim:{n:'Smart home charging via aggregator',eff:'+50% of EVs charge smartly'},
thuisbat:{n:'Home batteries with backup (60×)',eff:'600 kWh / 300 kW, 60 homes keep power'},
pv_corp:{n:'Solar PV on association flats',eff:'+300 kWp solar, lower housing costs'},
iso_corp:{n:'Insulation of association flats',eff:'Heat pump peak −15%, energy poverty −12 pp'},
buffer:{n:'Heat buffers for heat pumps',eff:'Heat pump peak −20%, cooling during heat'},
buurtbat:{n:'Neighbourhood battery 1 MWh',eff:'1000 kWh / 500 kW, uses a green space. In island mode 600 kWh stays reserved for care'},
laadplein:{n:'Charging hub with smart charging',eff:'+20% of EVs charge smartly, uses a green space'},
warmeplek:{n:'Community warm place',eff:'In the community centre: shelter for vulnerable people; during an outage only with island mode'},
netverz:{n:'Extra medium-voltage substation',eff:'+630 kW, ready after one round, uses a green space'},
island:{n:'Microgrid switch (island mode)',eff:'Solar and batteries keep working during an outage'},
ring:{n:'Second supply (ring grid)',eff:'Outages one third shorter, substation faults switched over quickly; ready after one round'},
flex:{n:'Local flexibility market',eff:'Batteries and V2G fully available against the peak'},
pv_bedr:{n:'Solar on business roof (cooperative)',eff:'+250 kWp solar'},
delen:{n:'Energy sharing in the neighbourhood',eff:'Energy poverty −6 pp; requires solar in the neighbourhood'},
lokaal:{n:'Local control without cloud',eff:'Smart charging and batteries largely keep working during a cyberattack'},
v2g:{n:'V2G delivery vans (20×)',eff:'600 kWh / 220 kW, fleet keeps driving. In island mode 200 kWh stays reserved for care'},
zorgbat:{n:'Battery with solar for care centre',eff:'400 kWh for critical care (40 kW)'},
diesel:{n:'Diesel backup generator',eff:'48 hours of care guaranteed; CO₂ and noise'},
noodplan:{n:'Community team with emergency plan',eff:'Volunteers visit vulnerable people: social resilience +26, also during an outage'},
proces:{n:'Flexible processes',eff:'80 kW less peak; businesses suffer less from a full grid'},
bedrijfsbat:{n:'Business battery with backup power',eff:'400 kWh / 200 kW, businesses partly keep running for a day during an outage'},
protocol:{n:'Low-power emergency protocol',eff:'Critical care needs 25 instead of 40 kW during an outage'}},
CR:{
uitval:{n:'Winter power outage',t:'A fault in the high-voltage grid cuts power to the neighbourhood: 48 hours in 2026, rising to 72 hours in 2040. A ring grid makes it one third shorter. It is 2 °C.',q:'Why does solar PV deliver nothing during an outage without island mode?'},
flaute:{n:'Dunkelflaute and cold spell',t:'Five days with hardly any sun or wind at −8 °C. All heat pumps run flat out and the evening peak rises 15%, and more later in the game.',q:'What is the difference between a battery’s power (kW) and energy (kWh) during five cold days?'},
congestie:{n:'Connection freeze due to congestion',t:'The grid operator announces a waiting list. Without ample grid capacity, no chargers, heat pumps or business connections can be added.',q:'What works faster: grid reinforcement or flexibility? And who pays for which solution?'},
prijs:{n:'Price spike',t:'A gas crisis pushes the power price to €0.80 per kWh for a week. Insulation and solar in the neighbourhood soften the blow; it gets bigger later in the game.',q:'Who in the neighbourhood is most vulnerable to high prices, and which measure protects them?'},
hitte:{n:'Heatwave',t:'Three days of 35 °C. Solar PV feeds in at its maximum, voltage rises and vulnerable residents need cooling.',q:'Is too much sun a problem for the grid operator or for the neighbourhood?'},
cyber:{n:'Cyberattack on aggregator',t:'The cloud platform that controls charging, batteries and, from 2035, heat pumps goes down. Suddenly everything runs at full power at once.',q:'Does smart control make the neighbourhood more vulnerable? How do you prevent a single point of failure?'},
water:{n:'Flooding in substation A',t:'A cloudburst floods the northern medium-voltage substation. Half the neighbourhood has no power until supply is switched over.',q:'What role does redundancy in the grid itself play, apart from generation and storage?'}}};
const NL={PH:PH.slice(),FN:FN.slice(),GEN:GEN.slice(),FORMATS:{},ACTORS:{},A:{},CR:{}};
const LTAB=[['FORMATS',FORMATS],['ACTORS',AC],['A',AX],['CR',CX]];
for(const[k,o]of LTAB)for(const id in o){NL[k][id]={};for(const f in EN[k][id])NL[k][id][f]=o[id][f];}
function applyLang(l){const T=l==='en'?EN:NL;PH.splice(0,9,...T.PH);FN.splice(0,9,...T.FN);GEN.splice(0,9,...T.GEN);for(const[k,o]of LTAB)for(const id in o)Object.assign(o[id],T[k][id]);}
