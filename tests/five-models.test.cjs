const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const models = require('../sp-five-models.js');
const rows = (gf,ga) => Array.from({length:8},(_,i)=>({gf:gf[i],ga:ga[i]}));
const h=rows([2,1,3,0,1,2,1,3],[1,1,0,2,1,2,0,0]);
const a=rows([0,1,1,2,0,2,1,1],[2,0,2,1,1,3,1,2]);
assert.equal(models.goals(h.slice(0,4),a).ready,false);
const out=models.goals(h,a);
assert.equal(out.models.length,5);
for(const m of out.models){
  assert.ok(Math.abs(m.home+m.draw+m.away-1)<1e-10);
  for(const p of [m.home,m.draw,m.away,m.over])assert.ok(p>=0&&p<=1);
}
assert.ok(new Set(out.models.map(x=>x.home.toFixed(6))).size>1,'methods differ');
assert.equal(models.shots([1,2,3,4]).ready,false);
const shots=models.shots([4,6,5,7,8,9]);
assert.equal(shots.models.length,5); assert.equal(shots.line,6.5);
assert.ok(shots.models.every(m=>m.p>=0&&m.p<=1));
const zero=models.shots([0,0,0,0,0]);
assert.ok(zero.models.every(m=>m.p===0));
assert.equal(models.shots([null,undefined,NaN,-1,2,3,4,5]).ready,false);
const html=fs.readFileSync('index.html','utf8');
const section=html.slice(html.indexOf('function renderFiveModelTable('),html.indexOf('function openMatchDetail(id)'));
const match={id:'1',home:'A',away:'B',kickoff:'2027-01-01T00:00:00Z',status:'scheduled'};
const history=Array.from({length:5},(_,i)=>({gf:i%3,ga:1,date:`2026-12-${String(10+i).padStart(2,'0')}T12:00:00Z`}));
const state={matchId:'1',shotAnalysis:{},shotAnalysisLoading:{}};
const ctx={state,SPFiveModels:models,findMatchAny:()=>match,matchState:m=>m.status,calendarSportStatus:()=>'',teamResults:()=>history,
  renderMatchDetailLegacy:()=>'',countryLabel:()=>'',fmtDailyKickoff:()=>'',fmtPct:p=>Math.round(p*100)+'%',esc:String,Date,Number,String};
vm.createContext(ctx);vm.runInContext(section,ctx);
let rendered=ctx.renderSingleMatchAnalysis();
assert.ok(rendered.includes('Résultat du match')&&rendered.includes('Nombre de buts')&&rendered.includes('Tirs par équipe'));
assert.ok(rendered.includes('non mesuré')); assert.ok(rendered.includes('Attaques récentes'));
state.isOfflineSnapshot=true;rendered=ctx.renderSingleMatchAnalysis();assert.ok(rendered.includes('Données en cache'));assert.ok(!rendered.includes('Attaques récentes'));
console.log('five model tests passed');
