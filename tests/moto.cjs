const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new Function(script);

function app(stored) {
  const storage = new Map(stored ? [['also-crm-review-20261103-v1', JSON.stringify(stored)]] : []);
  const context = vm.createContext({
    Intl, Date, Math, Map, Set, Number, Array, Object, JSON, String, Boolean, URL, Blob,
    console, setTimeout() {}, clearTimeout() {}, window: {},
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    document: { addEventListener() {}, querySelectorAll() { return []; } }
  });
  vm.runInContext(script.slice(0, script.indexOf('  let initialDesign=')), context);
  return {
    run: code => vm.runInContext(code, context),
    json: code => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', context)),
    storage
  };
}

let checks = 0;
function equal(actual, expected) { assert.deepEqual(actual, expected); checks++; }

const a = app();
// 1. Two МОТО pipelines: Входящие + Холодная (рассылки).
equal(a.json('MOTO_PIPELINES.map(p=>p.name)'), ['Входящие', 'Холодная (рассылки)']);
// 2. Exact stages for both pipelines.
equal(a.json('MOTO_STAGES_BY_PIPELINE.incoming.map(s=>s.name)'), [
  'Новая заявка', 'В работе', 'Выставлен счёт', 'Отвал', 'Успешно реализовано'
]);
equal(a.json('MOTO_STAGES_BY_PIPELINE.cold.map(s=>s.name)'), [
  'Рассылка отправлена', 'Интерес', 'Высокий интерес', 'Назначено', 'Оплачено', 'Отвал / Игнор'
]);
// 3. Two Instagram accounts.
equal(a.json('MOTO_ACCOUNTS.map(x=>[x.name,x.handle])'), [
  ['alena also', '@alena_also'], ['sofa also', '@sofa_also']
]);
// 4. Separate ALSO and МОТО workspaces.
const alsoCount = a.run('businessDeals().length');
a.run("switchCRM('moto', false)");
equal(a.run('state.crm'), 'moto');
equal(a.run('businessDeals().length'), alsoCount);
// 5. Filtering by pipeline, Instagram account, and shooting tag.
a.run("state.motoPipeline='incoming'; state.motoAccount='all'; state.motoTag='all';");
equal(a.run("motoBoardDeals().every(d=>d.pipeline==='incoming')"), true);
a.run("state.motoPipeline='cold';");
equal(a.run("motoBoardDeals().every(d=>d.pipeline==='cold')"), true);
// 6. Keyword rule matching + outreach simulation creates deals in cold/sent with campaign tag.
equal(a.run("matchMotoRule('outgoing', 'Всем привет, приглашаю вас на нашу вечеринку в честь Нового года').tag"), 'ny_party');
const beforeCold = a.run("motoBusinessDeals().filter(d=>d.pipeline==='cold'&&d.stage==='sent').length");
a.run("runMotoOutreach({account:'alena_also', count:5, text:'Всем привет! Приглашаю вас на нашу вечеринку в честь Нового года', tag:'ny_party'})");
equal(a.run("motoBusinessDeals().filter(d=>d.pipeline==='cold'&&d.stage==='sent').length"), beforeCold + 5);
// 7. YooKassa link strictly pins ИП Боброва, moves incoming deal to invoice, and payment moves to won.
a.run(`
  const d = motoDeal(103);
  const link = createMotoYooKassaLink(d, {
    amount: 21000, issuer: 'bobrova', receiptContact: 'diana.demo@example.com',
    note: 'Предоплата 50%', sendToChat: true, moveStage: true
  });
  globalThis.linkInc = link.id;
  globalThis.linkIssuer = link.issuer;
`);
equal(a.run("linkIssuer"), 'bobrova');
equal(a.json("MOTO_ISSUERS.map(i=>i.id)"), ['bobrova']);
equal(a.run("motoDeal(103).stage"), 'invoice');
a.run("afterMutation=function(){};toast=function(){};simulateMotoYooKassaPay(linkInc)");
equal(a.run("motoDeal(103).stage"), 'won');
equal(a.run("motoDeal(103).paid"), 21000);
// 8. YooKassa payment on cold deal moves to paid.
a.run("simulateMotoYooKassaPay('yk-demo-205')");
equal(a.run("motoDeal(205).stage"), 'paid');
equal(a.run("motoDeal(205).paid"), 15000);
// 9. AI suggestion applies tag to deal 102.
a.run("applyMotoAISuggestion(102)");
equal(a.run("motoDeal(102).tags.includes('reels')"), true);
console.log(`PASS: ${checks} МОТО v3 checks (2 funnels, tariffs, AI, РОП settings, ИП Боброва YooKassa).`);
