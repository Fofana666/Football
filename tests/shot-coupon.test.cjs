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
