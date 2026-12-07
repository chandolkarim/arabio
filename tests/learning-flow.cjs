const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const timers = [];
const node = { addEventListener(){}, querySelectorAll(){return []}, style:{setProperty(){}}, classList:{remove(){}}, innerHTML:'', dataset:{} };
const context = vm.createContext({ console, document:{getElementById:()=>node,addEventListener(){},querySelector(){return null}}, window:{}, localStorage:{getItem(){return null}}, setTimeout:fn=>timers.push(fn), clearTimeout(){}, requestAnimationFrame:fn=>fn() });
const source = fs.readFileSync('web/app.js','utf8').split('(async function boot()')[0];
vm.runInContext(source,context);
vm.runInContext(`
DATA = ${fs.readFileSync('web/data/sentences.json','utf8')};
state = {dialect:'egypt', progress:{}};
globalThis.assert = undefined;
`,context);
const run = code => vm.runInContext(code,context);
assert.equal(run('lessonQueue(sentencesOfDay(1), "lesson").length'),15);
assert.equal(run('lessonQueue(sentencesOfDay(1), "lesson").map(x=>x.type).join(",")'),'0,3,0,3,0,3,1,4,1,4,1,4,6,6,6');
assert.equal(run('lessonQueue(sentencesOfDay(1), "lesson").map(x=>x.index).join(",")'),'0,0,1,1,2,2,0,0,1,1,2,2,0,1,2');
assert.equal(run('lessonQueue(sentencesOfDay(1), "review").map(x=>x.type).join(",")'),'4,6,4,6,4,6');
run('const actualFinish = finishLesson; renderStep = () => {}; let finishCount=0; finishLesson=()=>finishCount++; startLesson(1); next(); next();');
assert.equal(timers.length,1,'double click must queue one transition');
timers.shift()();
assert.equal(run('lesson.cursor'),1);
for(let i=1;i<15;i++){run('next()');timers.shift()();}
assert.equal(run('finishCount'),1);
run('show=()=>{}; saveState=()=>{}; burst=()=>{}; finishLesson=actualFinish; startLesson(1); lesson.ratings={"001":true,"002":false,"003":true}; finishLesson(); finishLesson();');
assert.equal(run('progress().xp'),30,'completion must award XP only once');
assert.equal(run('progress().completedDays.join(",")'),'1');
assert.equal(run('Object.keys(progress().srs).length'),3);
assert.equal(run('progress().srs["002"].hard'),1);
assert.equal(run('progress().srs["002"].due === today(1)'),true);
run('startLesson(1, sentencesOfDay(1), "again");');
assert.equal(run('progress().xp'),30,'starting or abandoning a lesson must not save results');
run('lesson.ratings={"001":true,"002":false,"003":true}; finishLesson();');
assert.equal(run('progress().completedDays.length'),1,'repeat must not duplicate completion');
assert.equal(run('progress().srs["001"].due === today(3)'),true,'remembered expressions advance in SRS');
// 듣기 문제: 고른 나라 방언 음성으로 듣고, 틀린 보기에 오늘 배운 대화의 뜻이 나오지 않는다 (2026-12-04 검토 1·2번)
for (const dialect of ['egypt','jordan','gulf']) {
  run(`state.dialect='${dialect}'; startLesson(1); var asked=null, spoken=[]; quiz=(o)=>{asked=o}; speak=(s,v,side)=>spoken.push(v+':'+side);`);
  for (let i = 0; i < 3; i++) {
    timers.length = 0;
    run(`stepMeaning(lesson.list[${i}])`);
    timers.forEach(fn => fn());
    const asked = run('asked');
    assert.match(asked.kicker, /듣기/, 'dialect audio exists, so it is a listening question');
    assert.equal(asked.teacher, 'ammiya');
    assert.ok(asked.prompt.includes(`data-variant="${dialect}"`), 'replay button plays the dialect');
    assert.equal(asked.wrong.length, 2);
    const todays = run('lesson.list.map(s=>s.ko[s.blankSide])');
    for (const w of asked.wrong) assert.ok(!todays.includes(w), `decoy "${w}" must not be a meaning from today`);
  }
  const expected = [0, 1, 2].map(i => `${dialect}:${run(`lesson.list[${i}].blankSide`)}`);
  assert.equal(run('spoken.join(",")'), expected.join(','), 'auto-play uses the dialect audio');
}
// 100일 전부: 틀린 보기에 그날 대화의 뜻이 섞이지 않는다
for (let day = 1; day <= 100; day++) {
  run(`startLesson(${day})`);
  const bad = run(`lesson.list.flatMap(s => meaningDecoys(s).filter(w => lesson.list.some(t => t.ko[t.blankSide] === w)))`);
  assert.equal(bad.length, 0, `day ${day}`);
}
// 녹음 버튼: 마이크 권한을 기다리는 사이 두 번 눌러도 마이크는 한 번만 켜고, 그사이 화면을 떠났으면 바로 끈다 (2026-12-07)
(async () => {
  const pending = []; let stopped = 0;
  context.__pending = pending;
  run('startLesson(1); navigator = {mediaDevices:{getUserMedia:()=>new Promise(r=>__pending.push(r))}};');
  run('toggleRecording("001", ()=>{}); toggleRecording("001", ()=>{});');
  assert.equal(pending.length, 1, 'double tap must ask for the microphone once');
  pending[0]({ getTracks: () => [{ stop() { stopped++; } }] });
  await new Promise(r => setImmediate(r));
  assert.equal(stopped, 1, 'microphone opened after leaving the speaking screen must be turned off');
  assert.equal(run('recorder'), null);
  console.log('PASS: phase order, review order, transition guard, atomic completion, repeat progress and SRS scheduling, dialect listening and decoys, single microphone');
})().catch(error => { console.error(error); process.exitCode = 1; });
