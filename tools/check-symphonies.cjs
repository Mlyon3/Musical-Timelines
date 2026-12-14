const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
global.window=global;
for(const file of ['catalog','catalog-library','catalog-orchestral','logic'])vm.runInThisContext(fs.readFileSync('site/'+file+'.js','utf8'));
const app=fs.readFileSync('site/app.js','utf8');
vm.runInThisContext("const totalPairs=n=>n*(n-1)/2;const state={familiarity:{}};const libCatalog=window.CATALOG_LIB;"+app.slice(app.indexOf('function validBuild'),app.indexOf('const firstVisit'))+app.slice(app.indexOf('const ENSEMBLES'),app.indexOf('function buildAndPlay')));
const cfg={ensembles:['symphony'],composers:CATALOG_LIB.composers.map(c=>c.id),size:6,moments:false};
const pool=builderPool(cfg);
const expanded = process.argv.includes('--listening-room');
assert.equal(pool.length,expanded ? 55 : 45);
assert.equal(new Set(pool.map(w=>w.year)).size,expanded ? 46 : 37);
assert.equal(builderPool({...cfg,ensembles:['orchestral']}).length,expanded ? 77 : 67);
assert.throws(()=>buildDefinition({...cfg,size:10,composers:['beethoven']}));
const cats={'library-1':CATALOG_LIB};
for(const size of [6,10]) for(let i=0;i<500;i++){
const d=buildDefinition(validBuild({...cfg,size}));
const pieces=d.excerpts.map(e=>pool.find(w=>excerptFor(w).id===e.id));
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
assert.deepEqual(new Set(fixed.excerpts.map(e=>e.id)),new Set(handpicked.picks.map(x=>x+'-a')));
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
assert.equal(yearRange(pool),expanded ? '147 years · 1772–1919' : '127 years · 1782–1909');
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

if(expanded){
  const candidates=JSON.parse(fs.readFileSync('site/listening/index.html','utf8').split('const works=')[1].split(';\nconst key=')[0]);
  const chamber=builderPool({...cfg,ensembles:['chamber']});
  assert.equal(chamber.length,49);
  assert.equal(new Set(CATALOG_LIB.composers.map(c=>c.name)).size,19);
  assert.equal(new Set(CATALOG_LIB.works.map(w=>w.id)).size,CATALOG_LIB.works.length);
  for(const w of candidates){
    const found=[...pool,...chamber].find(x=>x.id===w.id);
    assert.equal(found.year,w.year);
    assert.equal(excerptFor(found).trackViewUrl,w.apple);
    assert.equal(excerptFor(found).provider,'apple');
    const picks=[w.id];
    const years=new Set([w.year]);
    for(const item of pool){
      if(!years.has(item.year)){years.add(item.year);picks.push(item.id)}
      if(picks.length===6)break;
    }
    const set=buildDefinition({manual:true,picks});
    assert.deepEqual(decodeSet(encodeSet(set),cats).initialOrder,set.initialOrder);
  }
  console.log('All 22 recording links, composer labels and shared rounds passed.');
}
