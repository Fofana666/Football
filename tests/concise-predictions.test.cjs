const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('index.html', 'utf8');
const resultsCode = html.slice(html.indexOf('function teamResults(name){'), html.indexOf("let _formMemoSig=''") );
const summaryCode = html.slice(html.indexOf('function concisePredictionData(m){'), html.indexOf('function renderConcisePredictions(){'));
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g,'');
const ctx = {state:{teamForm:{},results:[],dayMatches:[],cplEvents:[],liveMatches:[]}, normTeamName:norm,
  buildMatchModel: m => m.model, Date, Number, String, Set, Math};
vm.createContext(ctx); vm.runInContext(resultsCode + summaryCode, ctx);
const row = {id:'1', date:'2026-12-01T12:00:00Z', opponent:'Away', venue:'D',gf:2,ga:1,points:3,status:'finished'};
ctx.state.teamForm.home = [row];
ctx.state.results = [
  {id:'1',home:'Home',away:'Away',kickoff:row.date,status:'finished',score:{home:2,away:1}},
  {id:'different',home:'Home',away:'Away',kickoff:row.date,status:'finished',score:{home:2,away:1}},
  {id:'2',home:'Home',away:'Other',status:'live',score:{home:3,away:0}},
  {id:'3',home:'Home',away:'Other',status:'finished',score:{home:null,away:1}},
  {id:'4',home:'Home',away:'Other',status:'finished',statusName:'STATUS_FORFEIT',score:{home:3,away:0}},
  {id:'5',home:'Home',away:'Other',status:'finished',score:{home:0,away:0}},
];
assert.equal(ctx.teamResults('Home').length, 2, 'only unique completed matches with valid scores');
const model = {hf:{played:5},af:{played:5},model:{home:.5,draw:.25,away:.25}};
assert.equal(ctx.concisePredictionData({model}).ready,true);
assert.equal(ctx.concisePredictionData({model:{...model,hf:{played:4}}}).ready,false);
ctx.state._usingStaleNetwork=true; assert.equal(ctx.concisePredictionData({model}).ready,false);
ctx.state._usingStaleNetwork=false; assert.equal(ctx.concisePredictionData({model:{...model,model:{home:.8,draw:.5,away:.2}}}).ready,false);
console.log('concise prediction tests passed');
