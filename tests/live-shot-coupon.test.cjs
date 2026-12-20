const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const SPFiveModels=require('../sp-five-models');
const historical=Array(10).fill(18);
assert.equal(SPFiveModels.shotsLive(historical.slice(0,9),4,30).ready,false);
assert.equal(SPFiveModels.shotsLive(historical,4,9).ready,false);
assert.equal(SPFiveModels.shotsLive(historical,4,86).ready,false);
const model=SPFiveModels.shotsLive(historical,4,30);
assert.equal(model.ready,true);assert.equal(model.models.length,5);assert.ok(model.line>5);
assert.ok(model.models.every(x=>x.p>=.8&&x.p<=1));
assert.doesNotThrow(()=>SPFiveModels.shotsLive(Array(10).fill(100),100,10));
const html=fs.readFileSync('index.html','utf8');
const code=html.slice(html.indexOf('async function fetchLiveShotObservation('),html.indexOf('function renderLiveHub(){'));
const kickoff=new Date(Date.now()-30*60000).toISOString();
const match=(id,home,away)=>({id,home,away,homeId:id+'1',awayId:id+'2',slug:'test.league',source:'espn',status:'live',kickoff});
const a=match('1','A','B'),b=match('2','C','D');
const state={settings:{liveShotCount:2},liveMatches:[a,b],activeView:'other'};
let statusName='STATUS_FIRST_HALF',minute='30:00',liveShots=4,wrongTeam=false,options,saved=0;
const ctx={state,SPFiveModels,Date,Number,String,Array,Math,Set,encodeURIComponent,
  normTeamName:s=>String(s).toLowerCase(),sameMatchLoose:(x,y)=>x.home===y.home&&x.away===y.away,
  recentShotHistory:()=>historical,guessSlugFromLeague:()=>'',saveSettings:()=>saved++,currentLiveTab:()=>'',rerenderImmediate:()=>{},
  mapLimit:async(items,_,fn)=>Promise.all(items.map(fn)),fetchShotComboOutcome:async()=>({shots:20}),
  setTimeout:()=>1,clearTimeout:()=>{},esc:String,fmtClock:()=> '12:00',renderFiveModelTable:models=>'models:'+models.length,shotResultIsExpired:()=>false,
  getJSON:async(url,provider,key,opts)=>{options=opts;const id=url.match(/event=(\d+)/)[1];return {header:{id,competitions:[{status:{type:{name:statusName,completed:false},displayClock:minute}}]},id};},
  parseESPNShotStats:s=>({home:{id:wrongTeam?'wrong':s.id+'1',name:s.id==='1'?'A':'C',shots:liveShots},away:{id:s.id+'2',name:s.id==='1'?'B':'D',shots:2}})};
vm.createContext(ctx);vm.runInContext(code,ctx);
(async()=>{
  let o=await ctx.fetchLiveShotObservation(a);assert.equal(o.minute,30);assert.equal(o.stats.home.shots,4);
  assert.equal(options.fresh,true);assert.equal(options.noStale,true);
  statusName='STATUS_HALFTIME';assert.equal(await ctx.fetchLiveShotObservation(a),null);statusName='STATUS_FIRST_HALF';
  minute='';assert.equal(await ctx.fetchLiveShotObservation(a),null);minute='30:00';
  wrongTeam=true;assert.equal(await ctx.fetchLiveShotObservation(a),null);wrongTeam=false;
  const analysis={home:{},away:{}};
  const aa=ctx.liveShotCandidate(a,analysis,await ctx.fetchLiveShotObservation(a));
  const bb=ctx.liveShotCandidate(b,analysis,await ctx.fetchLiveShotObservation(b));
  assert.ok(aa&&bb);state.liveShotCoupon=[aa,bb];assert.equal(ctx.liveShotCouponReady([aa,bb],2),true);
  assert.equal(ctx.liveShotCouponReady([aa,aa],2),false);
  state.isOfflineSnapshot=true;assert.equal(ctx.liveShotCouponReady([aa,bb],2),false);state.isOfflineSnapshot=false;
  state.liveMatches[1].minuteNum=33;assert.equal(ctx.liveShotCouponReady([aa,bb],2),false);delete state.liveMatches[1].minuteNum;
  const ui=ctx.renderLiveShotCoupons();assert.match(ui,/tirs totaux en direct/);assert.match(ui,/models:5/);assert.match(ui,/aucune garantie/);
  assert.equal(ctx.liveShotCouponReady([{...aa,observedAt:Date.now()-61000},bb],2),false);
  liveShots=5;assert.equal(await ctx.saveLiveShotCoupon(),false,'changed live stats invalidate saved coupon');
  liveShots=4;assert.equal(await ctx.saveLiveShotCoupon(),true);assert.equal(saved,1);
  assert.equal(await ctx.saveLiveShotCoupon(),false,'duplicates not saved');
  assert.equal(state.settings.liveShotComboHistory[0].picks[0].observedShots,4);
  assert.ok(Number.isFinite(Date.parse(state.settings.liveShotComboHistory[0].picks[0].observedAt)));
  await ctx.settleLiveShotCoupons(true);
  assert.equal(state.settings.liveShotComboHistory[0].status,'valide');
  assert.ok(state.settings.liveShotComboHistory[0].picks.every(p=>p.result==='win'));
  console.log('live shot coupon tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
