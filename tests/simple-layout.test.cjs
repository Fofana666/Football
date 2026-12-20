const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
for(const id of ['statusPill','statusDot','statusText','authSlot','dailyBtn','searchBtn','themeBtn','shareBtn','refreshBtn','spPageTitle','spSyncText','bottomTabsInner']){
  assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id+' must remain available exactly once');
}
const start=html.indexOf('function renderCleanAccueil(){'),end=html.indexOf('\nfunction renderSmartOverview(){',start);
const toolsStart=html.indexOf('function renderPlus(){'),toolsEnd=html.indexOf('\nconst SPORT_CFG=',toolsStart);
const navStart=html.indexOf('function renderBottomTabs(){'),navEnd=html.indexOf('\nfunction renderTopSubtabs(){',navStart);
const tabs=html.slice(html.indexOf('const BOTTOM_TABS = ['),html.indexOf('const FOFANA_SUBTABS = ['));
const state={showAdvancedFofana:false,liveMatches:[{status:'live'},{status:'finished'}],settings:{},activeView:'dashboard'};
const ctx={state,Date,Array,esc:x=>String(x),fmtClock:()=> '12:30',spIcon:x=>'<svg data-icon="'+x+'"></svg>',renderFofana:()=>'<p>ancien contenu</p>',renderDailyHomeCoupon:()=>'<div>coupon du jour</div>',els:{bottomTabsInner:{}},stablePatch:(el,value)=>{el.html=value;}};
vm.createContext(ctx);vm.runInContext(tabs+html.slice(start,end)+html.slice(toolsStart,toolsEnd)+html.slice(navStart,navEnd),ctx);
let home=ctx.renderCleanAccueil();
for(const view of ['today','live','couponia','prolifick','plus'])assert.match(home,new RegExp('data-view="'+view+'"'));
assert.match(home,/1 match en cours/);assert.match(home,/sans garantie/);
state._usingStaleNetwork=true;assert.match(ctx.renderCleanAccueil(),/Données en cache/);state._usingStaleNetwork=false;
state.showAdvancedFofana=true;assert.match(ctx.renderCleanAccueil(),/ancien contenu/);state.showAdvancedFofana=false;
const tools=ctx.renderPlus();for(const view of ['prolifick','analyse','fiab','durees','cotes','tables','sports','glace','basket','nfl','mlb','vision','horsapp','settings','github'])assert.match(tools,new RegExp('data-view="'+view+'"'));
ctx.renderBottomTabs();assert.equal((ctx.els.bottomTabsInner.html.match(/class="bottom-tab/g)||[]).length,5);assert.match(ctx.els.bottomTabsInner.html,/data-view="dashboard" aria-current="page"/);assert.match(ctx.els.bottomTabsInner.html,/1 match en direct/);
state.activeView='prolifick';ctx.renderBottomTabs();assert.match(ctx.els.bottomTabsInner.html,/data-view="plus" aria-current="page"/);
console.log('simple layout tests passed');
