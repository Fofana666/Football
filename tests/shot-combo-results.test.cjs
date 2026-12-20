const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('index.html', 'utf8');
const section = html.slice(html.indexOf('async function fetchShotComboOutcome('), html.indexOf('function renderShotComboHistory(team)'));
let calls = [], replies = {}, saves = 0, lastOptions;
const context = {
  state: {settings: {shotComboHistory: []}, activeView: 'other'},
  ESPN_FINAL_NAMES: new Set(['STATUS_FINAL']),
  normTeamName: s => s.toLowerCase().trim(),
  parseESPNShotStats: s => s.stats,
  getJSON: async (url, provider, key, opts) => { lastOptions=opts; calls.push(url); const slug = url.match(/soccer\/([^/]+)\/summary/)[1]; if (!replies[slug]) throw Error('unavailable'); return replies[slug]; },
  mapLimit: async (items, _, fn) => Promise.all(items.map(fn)),
  saveSettings: () => saves++, rerenderImmediate: () => {},
  esc: String, console, Date, Number, String, Array, Set
};
vm.createContext(context); vm.runInContext(section, context);
const final = (shots, name = 'Home') => ({header: {competitions: [{status: {type: {completed: true}}}]}, stats: {home: {name, shots}}});
(async () => {
  let pick = {matchId:'123',slug:'missing',team:'Home',teamSide:'home',kickoff:new Date(Date.now()-86400000).toISOString(),line:8.5,direction:'Plus',result:'pending'};
  replies = {all: final(9)};
  assert.equal((await context.fetchShotComboOutcome(pick)).shots, 9);
  assert.equal(calls.length, 2, 'fallback when league is unavailable');
  assert.equal(lastOptions.fresh,true); assert.equal(lastOptions.noStale,true,'final checks must not use stale network responses');
  replies = {all: {header:{competitions:[{status:{type:{completed:false}}}]}, stats:{home:{name:'Home',shots:9}}}};
  assert.equal((await context.fetchShotComboOutcome(pick)).reason, 'Match non confirmé terminé');
  replies = {all: final(null)};
  assert.match((await context.fetchShotComboOutcome(pick)).reason, /indisponibles/);
  replies = {all: final(9, 'Other')};
  assert.match((await context.fetchShotComboOutcome(pick)).reason, /Équipe non confirmée/);
  replies = {missing: final(null), all: final(9)};
  assert.equal((await context.fetchShotComboOutcome(pick)).shots, 9, 'fallback after incomplete league response');
  replies = {all: {header:{competitions:[{status:{type:{completed:true,name:'STATUS_FORFEIT'}}}]},stats:{home:{name:'Home',shots:9}}}};
  assert.match((await context.fetchShotComboOutcome(pick)).reason, /non joué/);
  replies = {all: final(9, 'Different name')};
  replies.all.stats.home.id = '55';
  assert.equal((await context.fetchShotComboOutcome({...pick,teamId:'55'})).shots, 9, 'stable team identifier');
  assert.match((await context.fetchShotComboOutcome({...pick,teamId:'56'})).reason, /Équipe non confirmée/);
  replies = {all: final(9)};
  const recent = {...pick, matchId:'124', checkedAt: new Date().toISOString()};
  context.state.settings.shotComboHistory = [{picks:[pick,recent],status:'en_cours'}];
  await context.settleShotSpecialCombos();
  assert.equal(pick.result,'win'); assert.equal(recent.result,'pending'); assert.equal(saves,1);
  await context.settleShotSpecialCombos(true);
  assert.equal(recent.result,'win'); assert.equal(context.state.settings.shotComboHistory[0].status,'valide');
  const equal = {...pick, result:'pending', kickoff:'', checkedAt:'', line:9};
  const old = {createdAt:new Date(Date.now()-86400000).toISOString(), picks:[equal], status:'en_cours'};
  context.state.settings.shotComboHistory = [old];
  await context.settleShotSpecialCombos();
  assert.equal(equal.result,'pending', 'integer line equality is not a loss');
  assert.match(equal.checkReason, /Égalité/);
  assert.equal(old.status,'en_cours');
  const bad = {...pick, result:'pending', checkedAt:'', line:8.5, direction:'unknown'};
  context.state.settings.shotComboHistory = [{picks:[bad],status:'en_cours'}];
  await context.settleShotSpecialCombos();
  assert.equal(bad.result,'pending');
  assert.match(bad.checkReason,/invalide/);
  const metricSection = html.slice(html.indexOf('function shotStatNumber('), html.indexOf('function readShotMetric('));
  vm.runInContext(metricSection, context);
  assert.equal(context.shotStatNumber('N/A'), null);
  assert.equal(context.shotStatNumber('8/10'), null);
  assert.equal(context.shotStatNumber('0'), 0);
  console.log('shot combo result tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
