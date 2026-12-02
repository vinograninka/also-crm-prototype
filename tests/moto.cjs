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
// 1. Six stages in exact requested order.
equal(a.json('MOTO_STAGES.map(s=>s.name)'), [
  'Новая заявка', 'В работе', 'Предложение отправлено', 'Ждём оплату', 'Отвал', 'Оплачено'
]);
// 2. Two Instagram accounts: alena also and sofa also.
equal(a.json('MOTO_ACCOUNTS.map(x=>[x.name,x.handle])'), [
  ['alena also', '@alena_also'], ['sofa also', '@sofa_also']
]);
// 3. Default lead tags: incoming, subscription, cold.
equal(a.json('motoData().tags.map(t=>t.name)'), ['Входящий', 'Подписка', 'Холодный']);
// 4. Separate ALSO and МОТО workspaces; switching does not mutate ALSO deals.
const alsoCount = a.run('businessDeals().length');
a.run("switchCRM('moto', false)");
equal(a.run('state.crm'), 'moto');
equal(a.run('businessDeals().length'), alsoCount);
equal(a.run('motoBusinessDeals().length'), 11);
// 5. Board filtering by Instagram account and lead tag.
a.run("state.motoAccount='alena_also'; state.motoTag='all';");
equal(a.run("motoBoardDeals().every(d=>d.account==='alena_also')"), true);
a.run("state.motoAccount='all'; state.motoTag='subscription';");
equal(a.run("motoBoardDeals().every(d=>d.tags.includes('subscription'))"), true);
equal(a.run("motoBoardDeals().length > 0"), true);
// 6. Custom tag creation & idempotency.
a.run("ensureMotoTag('Повторная'); ensureMotoTag('повторная');");
equal(a.json("motoData().tags.filter(t=>t.name.toLowerCase()==='повторная').length"), 1);
// 7. YooKassa link creation moves deal to awaiting_payment and appends chat message.
a.run(`
  const d = motoDeal(105);
  const link = createMotoYooKassaLink(d, {
    amount: 16000, issuer: 'khromova', receiptContact: 'nata.demo@example.com',
    note: 'Предоплата 50%', sendToChat: true, moveStage: true
  });
  globalThis.createdLinkId = link.id;
`);
equal(a.run("motoDeal(105).stage"), 'awaiting_payment');
equal(a.run("motoActiveLink(105).amount"), 16000);
equal(a.run("motoDeal(105).messages.some(m=>m.side==='out'&&m.text.includes('yookassa.ru'))"), true);
// 8. Simulating YooKassa payment updates paid amount and moves deal to paid.
a.run("afterMutation=function(){};toast=function(){};simulateMotoYooKassaPay(createdLinkId)");
equal(a.run("motoDeal(105).stage"), 'paid');
equal(a.run("motoDeal(105).paid"), 16000);
equal(a.run("motoActiveLink(105) === undefined"), true);
// 9. Spam exclusion from МОТО board & conversations.
equal(a.run("motoBusinessDeals().some(d=>d.spam)"), false);
equal(a.run("motoConversations().some(d=>d.spam)"), false);
console.log(`PASS: ${checks} МОТО CRM checks (stages, 2 IG accounts, lead tags, YooKassa flow, isolation).`);
