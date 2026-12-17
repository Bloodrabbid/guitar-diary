'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const file = path => readFileSync(join(__dirname,'..',path));
const scope = 'https://example.org/guitar-diary/';

function worker() {
  const handlers = {}, entries = new Map(), deleted = [];
  const cache = {
    async addAll(requests) {
      for (const req of requests) {
        assert.ok(req.url.startsWith(scope));
        entries.set(req.url, file(req.url.slice(scope.length)));
      }
    },
    async match(key) { return entries.get(key); }
  };
  const context = vm.createContext({
    self:{registration:{scope},clients:{claim(){}},addEventListener:(name, fn)=>handlers[name]=fn},
    caches:{open:async()=>cache,keys:async()=>['other','guitar-diary:'+scope+':old'],delete:async n=>deleted.push(n)},
    URL, Request, fetch:async()=>{throw Error('Нет связи')}
  });
  vm.runInContext(file('sw.js').toString(), context);
  const lifecycle = type => new Promise(resolve => handlers[type]({waitUntil:resolve}));
  function get(path, method='GET') {
    let answer;
    handlers.fetch({request:new Request(new URL(path,scope),{method}),respondWith:p=>answer=p});
    return answer;
  }
  return {lifecycle,get,deleted};
}

test('Без сети открываются корень GitHub Pages, плеер, гриф и все локальные ресурсы', async()=>{
  const {lifecycle,get,deleted}=worker();
  await lifecycle('install');
  await lifecycle('activate');
  assert.deepEqual(deleted,['guitar-diary:'+scope+':old']);
  for(const path of ['./','./?fast=1','index.html?from=home','trainer.html','assets/guitar.svg']){
    assert.deepEqual(await get(path),file(path.split('?')[0]==='./'?'index.html':path.split('?')[0]));
  }
  const html=file('index.html').toString();
  for(const [,path] of html.matchAll(/(?:src|href)="((?:js\/|assets\/|manifest\.)[^"]+)"/g)){
    assert.deepEqual(await get(path),file(path),path);
  }
  const manifest=JSON.parse((await get('manifest.webmanifest')).toString());
  assert.equal(new URL(manifest.start_url, scope).href,scope);
  for(const icon of manifest.icons) assert.deepEqual(await get(icon.src),file(icon.src));
});

test('Кэш не перехватывает запись, CSV, другие сайты и соседние проекты', async()=>{
  const {get}=worker();
  for(const path of ['../index.html','data.csv','https://docs.google.com/index.html','https://example.org/guitar-diary-2/']) {
    assert.equal(get(path),undefined);
  }
  assert.equal(get('index.html','POST'),undefined);
});
