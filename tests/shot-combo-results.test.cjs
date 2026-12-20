const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('index.html', 'utf8');
const section = html.slice(html.indexOf('async function fetchShotComboOutcome('), html.indexOf('function renderShotComboHistory(team)'));
let calls = [], replies = {}, saves = 0;
const context = {
  state: {settings: {shotComboHistory: []}, activeView: 'other'},
  ESPN_FINAL_NAMES: new Set(['STATUS_FINAL']),
  normTeamName: s => s.toLowerCase().trim(),
  parseESPNShotStats: s => s.stats,
  getJSON: async url => { calls.push(url); const slug = url.match(/soccer\/([^/]+)\/summary/)[1]; if (!replies[slug]) throw Error('unavailable'); return replies[slug]; },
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
  replies = {all: {header:{competitions:[{status:{type:{completed:false}}}]}, stats:{home:{name:'Home',shots:9}}}};
  assert.equal((await context.fetchShotComboOutcome(pick)).reason, 'Match non confirmé terminé');
  replies = {all: final(null)};
  assert.match((await context.fetchShotComboOutcome(pick)).reason, /indisponibles/);
  replies = {all: final(9, 'Other')};
  assert.match((await context.fetchShotComboOutcome(pick)).reason, /Équipe non confirmée/);
  replies = {all: final(9)};
  const recent = {...pick, matchId:'124', checkedAt: new Date().toISOString()};
  context.state.settings.shotComboHistory = [{picks:[pick,recent],status:'en_cours'}];
  await context.settleShotSpecialCombos();
  assert.equal(pick.result,'win'); assert.equal(recent.result,'pending'); assert.equal(saves,1);
  await context.settleShotSpecialCombos(true);
  assert.equal(recent.result,'win'); assert.equal(context.state.settings.shotComboHistory[0].status,'valide');
  console.log('shot combo result tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
