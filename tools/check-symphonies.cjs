const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
global.window=global;
for(const file of ['catalog','catalog-library','catalog-orchestral','logic'])vm.runInThisContext(fs.readFileSync('site/'+file+'.js','utf8'));
const app=fs.readFileSync('site/app.js','utf8');
vm.runInThisContext("const totalPairs=n=>n*(n-1)/2;const state={familiarity:{}};const libCatalog=window.CATALOG_LIB;"+app.slice(app.indexOf('function validBuild'),app.indexOf('const firstVisit'))+app.slice(app.indexOf('const ENSEMBLES'),app.indexOf('function buildAndPlay')));
const cfg={ensembles:['symphony'],composers:CATALOG_LIB.composers.map(c=>c.id),size:6,moments:false};
const pool=builderPool(cfg);
assert.equal(pool.length,44);
assert.equal(new Set(pool.map(w=>w.year)).size,37);
assert.equal(builderPool({...cfg,ensembles:['orchestral']}).length,66);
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
