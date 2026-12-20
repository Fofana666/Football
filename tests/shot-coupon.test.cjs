const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const SPFiveModels = require('../sp-five-models.js');
const html = fs.readFileSync('index.html','utf8');
const analysis = html.slice(html.indexOf('function recentShotHistory('),html.indexOf('async function fetchShotComboOutcome('));
const render = html.slice(html.indexOf('function renderPredictedShotSpecialCombo('),html.indexOf('function renderCouponIA('));
let saved=0;
const state={settings:{shotComboHistory:[]},shotSpecialComboTarget:2,shotSpecialComboLoaded:true,shotSpecialCombo:[],liveMatches:[]};
const ctx={state,SPFiveModels,Date,Number,String,Array,Set,Math,
  sameMatchLoose:(a,b)=>a.home===b.home&&a.away===b.away,
  renderShotComboHistory:()=>'',renderShotComboOutcomes:()=>'',
  guessSlugFromLeague:()=>'',saveSettings:()=>saved++,esc:String,fmtPct:n=>String(n)};
vm.createContext(ctx);vm.runInContext(analysis+render,ctx);
const kickoff=new Date(Date.now()+86400000).toISOString();
const team={total:10,totalSamples:10,totalHistoryMatches:Array.from({length:10},(_,i)=>({id:'h'+i,date:new Date(Date.now()-(i+1)*86400000).toISOString(),shots:10}))};
const selection=(id,home,away)=>({match:{id,home,away,kickoff,status:'scheduled'},team,side:'home',pick:{side:'Plus',line:SPFiveModels.shots(Array(10).fill(10)).line,p:.8}});
const a=selection('1','A','B'),b=selection('2','C','D');
state.shotSpecialCombo=[a,b];
assert.equal(ctx.shotCouponReady([a,b],2),true);
assert.equal(ctx.shotCouponReady([a],2),false);
assert.equal(ctx.shotCouponReady([a,{...b,match:{...b.match,home:'A',away:'B'}}],2),false,'same match duplicated');
assert.equal(ctx.shotCouponReady([a,{...b,pick:{side:'Plus',line:40.5}}],2),false,'line must match analysis');
state.liveMatches=[{id:'2',status:'live'}];assert.equal(ctx.shotCouponReady([a,b],2),false);state.liveMatches=[];
let markup=ctx.renderPredictedShotSpecialCombo();
assert.match(markup,/Coupon complet/);assert.match(markup,/shot-combo-archive/);assert.equal(saved,0,'render must not archive');
assert.ok(ctx.archiveShotSpecialCombo([a,b],2));assert.equal(saved,1);
state.shotSpecialCombo=[a];markup=ctx.renderPredictedShotSpecialCombo();assert.match(markup,/Coupon incomplet/);assert.doesNotMatch(markup,/shot-combo-archive/);
state.isOfflineSnapshot=true;state.shotSpecialCombo=[a,b];markup=ctx.renderPredictedShotSpecialCombo();assert.match(markup,/Données en cache/);assert.doesNotMatch(markup,/shot-combo-archive/);
console.log('shot coupon tests passed');
// Un taux ne doit inclure que les coupons enregistrés avant match et
// entièrement vérifiés par la méthode finale actuelle.
const evidenceCode=html.slice(html.indexOf('function shotCouponEvidence('),html.indexOf('function renderShotComboOutcomes('));
vm.runInContext(evidenceCode,ctx);
const kickoffPast=new Date(Date.now()-86400000).toISOString();
const created=new Date(Date.now()-2*86400000).toISOString();
const verified=new Date().toISOString();
let nextId=1;
const pick=()=>({matchId:String(nextId++),teamSide:'home',kickoff:kickoffPast,verifiedAt:verified,verifiedSource:'espn_final_v1',shots:11,line:9.5,direction:'Plus',result:'win'});
const record=()=>({trackingVersion:1,createdAt:created,picks:[pick(),pick()]});
const win=record(),loss=record();loss.picks[0].shots=8;loss.picks[0].result='loss';
const pending=record();pending.picks[0].verifiedSource='';
const old=record();delete old.trackingVersion;
const late=record();late.createdAt=verified;
const inconsistent=record();inconsistent.picks[0].result='loss';
let evidence=ctx.shotCouponEvidence([win,win,loss,pending,old,late,inconsistent,{trackingVersion:1,picks:[null,null]}]);
assert.equal(evidence.wins,1);assert.equal(evidence.losses,1);assert.equal(evidence.pending,2);assert.equal(evidence.excluded,4);
assert.match(ctx.renderShotCouponEvidence(Array.from({length:29},record)),/Mesure insuffisante/);
assert.match(ctx.renderShotCouponEvidence(Array.from({length:30},record)),/100 % observés/);
assert.match(ctx.renderShotCouponEvidence(Array.from({length:30},record)),/ne mesure ni.*chances futures/);
console.log('shot coupon evidence tests passed');
