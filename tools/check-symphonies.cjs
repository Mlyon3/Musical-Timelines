const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
global.window=global;
for(const file of ['catalog','catalog-library','catalog-orchestral','logic'])vm.runInThisContext(fs.readFileSync('site/'+file+'.js','utf8'));
const app=fs.readFileSync('site/app.js','utf8');
vm.runInThisContext("const totalPairs=n=>n*(n-1)/2;const state={familiarity:{},definitions:[]};const libCatalog=window.CATALOG_LIB;"+app.slice(app.indexOf('function validBuild'),app.indexOf('const firstVisit'))+app.slice(app.indexOf('const ENSEMBLES'),app.indexOf('function buildAndPlay')));
const cfg={ensembles:['symphony'],composers:CATALOG_LIB.composers.map(c=>c.id),size:6,moments:false};
const pool=builderPool(cfg);
assert.equal(pool.length,61);
assert.equal(new Set(pool.map(w=>w.year)).size,49);
assert.equal(builderPool({...cfg,ensembles:['orchestral']}).length,83);
assert.throws(()=>buildDefinition({...cfg,size:10,composers:['beethoven']}));
const cats={'library-1':CATALOG_LIB};
for(const size of [6,10]) for(let i=0;i<500;i++){
const d=buildDefinition(validBuild({...cfg,size}));
const pieces=resolveExcerpts(CATALOG_LIB,d).map(e=>pool.find(w=>w.id===e.workId));
assert.equal(new Set(pieces.map(w=>w.year)).size,size);
assert.equal(new Set(pieces.map(w=>w.composerId)).size,size);
assert.deepEqual(decodeSet(encodeSet(d),cats).initialOrder,d.initialOrder);
}
const old='WzEsImxpYnJhcnktMSIsIisiLFtbImJyYWhtcy1zeW1waG9ueTQtYSIsMV0sWyJzY2h1YmVydC1zeW1waG9ueS0zLWEiLDFdLFsiZHZvcmFrLXN5bXBob255LTgtYSIsMV0sWyJiZWV0aG92ZW4tZXJvaWNhLWEiLDFdLFsic2NodW1hbm4tcmhlbmlzaC1hIiwxXSxbIm1lbmRlbHNzb2huLXNjb3R0aXNoLWEiLDFdXSxbMCwxLDIsMyw0LDVdXQ';
assert.equal(encodeSet(decodeSet(old,cats)),old);
console.log('Passed');
validateCatalog(CATALOG);
assert.ok(!JSON.stringify(CATALOG).includes('PMLP01607'));
const additions = JSON.parse(fs.readFileSync('tools/symphonies.json','utf8'));
for (const work of additions) {
  if(work.retired){ assert.ok(!pool.some(w=>w.id===work.id)); continue; }
  const item=pool.find(w=>w.id===work.id);
  const clip=excerptFor(item);
  assert.equal(clip.appleId,work.appleId);
  assert.equal(clip.excerptStart,0);
  assert.equal(clip.provider,'apple');
  assert.ok(clip.trackViewUrl.includes(String(clip.appleId)));
}
const ids=buildDefinition(cfg).initialOrder;
const attempt={...freshGame(ids),guessOn:true,guesses:{[ids[0]]:'mahler'},order:ids.slice().reverse()};
assert.deepEqual(restoreGame(JSON.parse(JSON.stringify(attempt)),ids),attempt);
console.log('Catalog, restored composer guesses and shared links passed.');
const handpicked = {manual:true,picks:['mahler-symphony-9','bruckner-symphony-7','tchaikovsky-symphony-6','dvorak-symphony-8','mahler-symphony-4','beethoven-symphony-8']};
const fixed=buildDefinition(validBuild(handpicked));
assert.deepEqual(new Set(resolveExcerpts(CATALOG_LIB,fixed).map(e=>e.workId)),new Set(handpicked.picks));
assert.deepEqual(decodeSet(encodeSet(fixed),cats).initialOrder,fixed.initialOrder);
assert.throws(()=>buildDefinition({...handpicked,picks:[...handpicked.picks.slice(0,5),'dvorak-new-world']}));
const tracks=[{id:'a',year:1800},{id:'b',year:1821},{id:'c',year:1822}];
assert.deepEqual(listeningPair(tracks,['a','event','b','c']),{ids:['b','c'],gap:1,reversed:false});
assert.deepEqual(listeningPair(tracks,['b','a','c']),{ids:['a','b'],gap:21,reversed:true});
assert.equal(listeningPair(tracks,['c','b','a']).gap,1);
const legacy={...fixed,excerpts:fixed.excerpts.map(e=>e.id==='dvorak-symphony-8-a'?{id:'dvorak-symphony-6-a',version:1}:e),initialOrder:fixed.initialOrder.map(id=>id==='dvorak-symphony-8-a'?'dvorak-symphony-6-a':id)};
assert.deepEqual(decodeSet(encodeSet(legacy),cats).initialOrder,legacy.initialOrder);
console.log('Manual sets, year collisions, replay pairs and retired works passed.');

assert.equal(yearRange(builderPool(DEFAULT_BUILD)), '87 years · 1800–1887');
assert.equal(DEFAULT_BUILD.moments, false);
assert.equal(validBuild({...cfg, moments: undefined}).moments, false);
assert.equal(validBuild({...cfg, moments: true}).moments, true);
assert.equal(yearRange(pool),'161 years · 1782–1943');
assert.equal(validBuild({...cfg,span:99}).span,0);
assert.equal(validBuild({...cfg,span:10}).span,10);
const boundary = [1800,1801,1803,1806,1808,1810,1899].map(year=>({year}));
assert.equal(eligibleWorks(spanWindows(boundary,cfg,10)).length,6);
assert.equal(spanWindows(boundary,cfg,9).length,0);
const collision = [1800,1801,1802,1803,1804,1805].map(year=>({year}));
assert.equal(spanWindows(collision,{...cfg,moments:true},5).length,0);
let checked=0, infeasible=0;
for (const span of [10,15,30]) for(const size of [6,10]) for(const moments of [false,true]) {
  for(const base of [cfg,DEFAULT_BUILD,{...cfg,ensembles:['chamber','piano','orchestral']}]) {
    const settings=validBuild({...base,span,size,moments});
    const possible=eligibleWorks(spanWindows(builderPool(settings),settings,span));
    if (!possible.length) {
      assert.throws(()=>buildDefinition(settings), /Widen/);
      infeasible++;
      continue;
    }
    for(let i=0;i<25;i++){
      const d=buildDefinition(settings);
      const actual=resolveExcerpts(CATALOG_LIB,d).map(e=>CATALOG_LIB.works.find(w=>w.id===e.workId));
      const dates=actual.map(w=>w.year);
      assert.equal(new Set(dates).size,dates.length);
      assert.ok(Math.max(...dates)-Math.min(...dates)<=span);
      assert.equal(actual.length,size+(moments?size===6?1:2:0));
      const music=actual.filter(w=>w.kind!=='event');
      assert.equal(music.length,size);
      assert.ok(music.every(w=>possible.includes(w)));
      assert.deepEqual(decodeSet(encodeSet(d),cats).initialOrder,d.initialOrder);
      checked++;
    }
  }
}
console.log(checked,'bounded draws passed,',infeasible,'impossible combinations rejected');
assert.equal(freshGame(ids).guessOn, true);
assert.equal(restoreGame({order: ids, submitted: false},ids).guessOn, true);
const paused = restoreGame({...attempt,guessOn:false},ids);
assert.equal(paused.guessOn,false);
assert.deepEqual(paused.guesses,attempt.guesses);
assert.equal(freshGame(ids).guessOn,true);
console.log('New round defaults, legacy saves and per-round opt-out passed.');

for (const ensembles of [[], ['piano'], ['symphony'], ['chamber','piano'], ['orchestral']]) {
  const available = availableComposers(ensembles);
  const expected = new Set(builderPool({...cfg, ensembles}).map(w => w.composerId));
  assert.deepEqual(new Set(available.map(c => c.id)), expected);
  if (!available.length) continue;
  assert.equal(composerSummary(available, []), 'Choose composers');
  assert.equal(composerSummary(available, available), 'All ' + available.length + ' composers');
  assert.equal(composerSummary(available, available.slice(0, 1)), available[0].name);
  assert.match(composerSummary(available, available.slice(0, 4)), /and 1 more$/);
}
console.log('Composer filters and selection summaries passed.');
// One card can shift every position without disturbing the other five.
{
  const correct = [...'ABCDEF'];
  assert.deepEqual(scoreOrder([...'FABCDE'], correct),
    { sequence: 5, moves: 1, pairs: 10, total: 15, exact: 0 });
  for (const [order, sequence, pairs] of [
    ['ABCDEF', 6, 15], ['ABDCEF', 5, 14], ['BACDFE', 4, 13],
    ['FEDCBA', 1, 0], ['GABCDEF', 6, 15], ['ABCDEFGHIJK', 11, 55],
  ]) {
    const score = scoreOrder([...order], [...order].sort());
    assert.equal(score.sequence, sequence);
    assert.equal(score.moves, order.length - sequence);
    assert.equal(score.pairs, pairs);
  }
  assert.throws(() => scoreOrder([...'ABCDEE'], correct));
  console.log('Timeline sequences, moves and pair scores passed.');
}

// Draw once per work, reuse on replay, rotate only for a new definition.
{
  const variants=CATALOG_LIB.excerpts.filter(e=>e.alternate);
  assert.equal(variants.length,14);
  for(const alt of variants){
    const w=pool.find(w=>w.id===alt.workId);
    const primary=excerptFor(w);
    assert.notEqual(primary.id,alt.id);
    assert.ok(primary.catalogue && alt.catalogue && alt.history.story && alt.history.source);
    const picks=[w];
    for (const other of pool) {
      if(picks.length<6 && !picks.some(p=>p.year===other.year)) picks.push(other);
    }
    const manual={manual:true,picks:picks.map(p=>p.id)};
    const a=buildDefinition(manual);
    state.definitions.push(a);
    const b=buildDefinition(manual);
    const ref=d=>d.excerpts.find(e=>e.id===primary.id||e.id===alt.id);
    assert.deepEqual(new Set([ref(a).id,ref(b).id]),new Set([primary.id,alt.id]));
    for(const d of [a,b]){
      const decoded=decodeSet(encodeSet(d),cats);
      assert.deepEqual(decoded.excerpts,d.excerpts);
      assert.deepEqual(decoded.initialOrder,d.initialOrder);
      assert.deepEqual(restoreCollection({...emptyCollection(),definitions:[d]},cats).definitions[0].excerpts,d.excerpts);
    }
    const repeated={...a,excerpts:[...a.excerpts,ref(b)],initialOrder:[...a.initialOrder,ref(b).id]};
    assert.throws(()=>validateDefinition(repeated,cats),/distinct works/);
    state.definitions.length=0;
  }
  console.log('Movement rotation, duplicate rejection, replay and exact links passed.');
}

{
  const profiles=JSON.parse(fs.readFileSync('tools/repertoire.json','utf8'));
  assert.equal(profiles.length,16);
  for (const row of profiles) {
    assert.ok(row.story && row.chapter && row.source.startsWith('https://'));
    const active=pool.find(w=>w.id===row.id);
    assert.equal(Boolean(active),Boolean(row.recording));
    if (active && row.recording.appleId) assert.equal(excerptFor(active).appleId,row.recording.appleId);
    else if (active) assert.equal(excerptFor(active).audioPath,row.recording.audioPath);
  }
  const years=profiles.filter(w=>w.year>=1916 && w.year<=1924);
  assert.equal(years.length,6);
  assert.equal(spanWindows(years,cfg,10).length,1);
  assert.throws(()=>buildDefinition({manual:true,picks:['mozart-symphony-39','mozart-symphony-40',...handpicked.picks.slice(0,4)]}),/different years/);
  console.log('Repertoire coverage, recordings and shared Mozart year passed.');
}
