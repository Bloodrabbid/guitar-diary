'use strict';

// День на сайте сменяется в 5 утра.
const siteDay = (t = Date.now()) => new Date(t - 5 * 3600e3);
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');
const read = path => readFileSync(join(__dirname,'..',path), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const day = siteDay().getDate();
const csv = minutes => [
  ',Дата,1,2,3,4,5,6,7,' + day,
  ',BPM,36,38,40,42,44,46,48,53',
  ...Array.from({length:17},(_,i)=>',Упр '+(i+1)+',1,1,1,1,1,1,1,'+(i===0?minutes:''))
].join('\n');

async function open(online, data={}, query='') {
  const dom = new JSDOM(read('index.html'), {
    url:'https://diary.test/guitar-diary/'+query, runScripts:'outside-only', pretendToBeVisual:true
  });
  const w = dom.window, d = w.document;
  const $ = id => d.getElementById(id);
  const run = code => vm.runInContext(code,dom.getInternalVMContext());
  const posts=[], errors=[];
  w.addEventListener('error',e=>errors.push(e.error));
  Object.defineProperty(w.navigator,'onLine',{get:()=>online});
  Object.defineProperty(w,'crypto',{value:require('node:crypto').webcrypto});
  for (const [k,v] of Object.entries(data)) w.localStorage.setItem(k,v);
  w.scrollTo=()=>{};
  w.structuredClone=structuredClone;
  w.setInterval=w.requestAnimationFrame=()=>0;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.HTMLFormElement.prototype.requestSubmit=function(){this.dispatchEvent(new w.Event('submit',{cancelable:true}))};
  w.fetch=async (url,options)=>{
    if (!online) throw Error('offline');
    if(options.method==='POST') {
      const body=JSON.parse(options.body);
      posts.push(body);
      return {json:async()=>body.pin==='test'?{ok:true}:{ok:false,error:'PIN'}};
    }
    return {ok:true,text:async()=>csv(10)};
  };
  for(const el of d.querySelectorAll('script[src]')) run(read(el.getAttribute('src')));
  await settle();
  return {run,$,d,posts,storage:()=>({...w.localStorage}),
    connect:async value=>{online=value;w.dispatchEvent(new w.Event(online?'online':'offline'));await settle()},
    close:()=>{w.close();assert.deepEqual(errors,[])}};
}

test('Копия дневника сохраняет неделю и темп. Курс без сети переживает перезапуск',async()=>{
  const first = await open(true);
  const saved=first.storage();
  first.close();
  const app=await open(false,saved);
  try {
    assert.equal(app.$('plan').children.length,10);
    assert.equal(app.$('h-tempo').textContent,'53 BPM');
    app.$('go').click();
    app.run('S.acc={1:120,2:60}; S.complete=true; finish()');
    assert.equal(app.posts.length,0);
    assert.equal(app.$('draft-list').children.length,1);
    assert.equal(app.run('pending()'),null);
    const next=await open(false,app.storage());
    assert.equal(next.$('draft-list').children.length,1);
    assert.deepEqual(JSON.parse(next.storage()['gd-drafts'])[0].minutes,{'1':2,'2':1});
    next.close();
  } finally {app.close()}
});

test('Без копии можно сохранить две тренировки. Отправка после подключения прибавляет минуты к свежим данным',async()=>{
  const app=await open(false);
  const {$,d,connect,posts,storage}=app;
  try {
    for(const value of [4,8]){
      $('manual').click();
      assert.equal($('d-pinw').hidden,true);
      d.querySelector('#d-list input').value=value;
      $('d-bpm').value=55;
      $('d-form').requestSubmit();
      $('p-x').click();
    }
    assert.equal($('draft-list').children.length,2);
    $('draft-list').firstChild.click();
    await connect(true);
    assert.equal(posts.length,0);
    assert.equal($('d-day').value,'1|'+day);
    $('d-pin').value='wrong';
    $('d-form').requestSubmit();await settle();
    assert.equal($('draft-list').children.length,2);
    $('d-pin').value='test';
    $('d-form').requestSubmit();$('d-form').requestSubmit();await settle();
    assert.equal(posts.length,2);
    assert.deepEqual(posts[1].minutes,{'Упр 1':14});
    assert.equal(posts[1].bpm,55);
    assert.equal($('draft-list').children.length,1);
    assert.ok(!storage()['gd-drafts'].includes('"pin"'));
    assert.equal(JSON.parse(storage()['gd-drafts'])[0].minutes['1'],8);
  } finally {app.close()}
});

test('Пробная сессия изолирована, потеря сети переключает открытую форму на локальную запись',async()=>{
  const app=await open(true);
  try {
    app.$('manual').click();
    app.d.querySelector('#d-list input').value=6;
    await app.connect(false);
    assert.equal(app.$('d-save').textContent,'Сохранить на устройстве');
    app.$('d-form').requestSubmit();
    assert.equal(app.posts.length,0);
    const trial=await open(false,app.storage(),'?fast=1');
    assert.equal(trial.$('draft-list').children.length,0);
    assert.equal(trial.run('last'),null);
    trial.close();
  } finally {app.close()}
});

test('Тренировка считает только игру, переключается вручную и хранится отдельно от курса',async()=>{
  const pending=JSON.stringify({acc:{8:60},bpm:60});
  const resume=JSON.stringify({d:siteDay().toDateString(),night:1,ids:[1,2],i:1,course:true,left:100});
  const app=await open(true,{'gd-pending':pending,'gd-resume':resume});
  const {$,run}=app;
  let state;
  try {
    run('let time=1000; performance.now=()=>time; function advanceTime(ms){for(;ms>0;ms-=1000){time+=Math.min(ms,1000);tickPlayer()}}');
    $('train').click();
    const times=()=>[$('training-time').textContent,$('p-time').textContent];
    assert.deepEqual(times(),['0:00','0:00']);
    $('p-go').click();
    run('advanceTime(3000)');
    assert.deepEqual(times(),['0:00','0:00']);
    run('advanceTime(541000)');
    assert.equal($('training-exercise').value,'0');
    assert.deepEqual(times(),['9:01','9:01']);
    $('p-next').click();
    run('advanceTime(3000)');
    assert.deepEqual(times(),['9:01','0:00']);
    run('advanceTime(41000)');
    $('p-go').click();
    run('advanceTime(60000)');
    assert.deepEqual(times(),['9:42','0:41']);
    $('training-exercise').value='4';
    $('training-exercise').onchange();
    assert.deepEqual(times(),['9:42','0:00']);
    $('p-go').click();
    run('advanceTime(3000);advanceTime(10000)');
    $('p-go').click();
    $('step-forward').click();
    $('p-x').click();
    state=app.storage();
  } finally {app.close()}
  const next=await open(false,state);
  try {
    next.$('train').click();
    assert.equal(next.$('training-exercise').value,'4');
    assert.equal(next.$('training-time').textContent,'9:52');
    assert.equal(next.$('p-time').textContent,'0:10');
    assert.equal(next.$('position').value,'2');
    assert.equal(next.run('S.run'),false);
    next.$('p-fin').click();
    const data=next.storage();
    assert.equal(data['gd-training'],undefined);
    assert.equal(data['gd-resume'],resume);
    assert.equal(data['gd-pending'],pending);
    assert.deepEqual(JSON.parse(data['gd-drafts'])[0].minutes,{'1':9,'2':1});
    assert.equal(next.posts.length,0);
  } finally {next.close()}
});

test('Легато по выбору в обычных упражнениях, обязательно в Hammer-on и Pull-off',async()=>{
  const app=await open(false);
  const {$}=app;
  try {
    $('train').click();
    assert.equal($('o-legato').checked,false);
    $('step-forward').click();
    assert.match($('pick-stroke').textContent,/Downstroke/);
    $('o-legato').click();
    assert.equal($('pick-stroke').textContent,'Легато');
    $('o-legato').click();
    for(const v of ['5','6']){
      $('training-exercise').value=v;
      $('training-exercise').onchange();
      assert.equal($('o-legato').disabled,true);
      assert.equal($('o-legato').checked,true);
      $('step-forward').click();
      assert.equal($('pick-stroke').textContent,'Легато');
    }
    $('p-next').click();
    assert.equal($('o-legato').checked,false);
    assert.equal($('o-legato').disabled,false);
  } finally {app.close()}
});

test('Звук нот запоминается после перезагрузки без сети независимо от метронома',async()=>{
  const first=await open(true);
  let state;
  try {
    first.$('train').click();
    assert.equal(first.$('o-notes').checked,true);
    first.$('o-notes').click();
    first.$('p-next').click();
    assert.equal(first.$('o-notes').checked,false);
    state=first.storage();
  } finally {first.close()}
  const next=await open(false,state);
  try {
    next.$('go').click();
    assert.equal(next.$('o-notes').checked,false);
    assert.equal(next.$('o-click').checked,true);
    next.$('o-notes').click();
    state=next.storage();
  } finally {next.close()}
  const last=await open(false,state);
  try {assert.equal(last.$('o-notes').checked,true)} finally {last.close()}
});
