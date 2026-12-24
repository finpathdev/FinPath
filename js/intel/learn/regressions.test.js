import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { deflate, fvMonthly } from '../life/engine.js';

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../../../sw.js', import.meta.url), 'utf8');
const portfolioSql = readFileSync(new URL('../../../supabase/migrations/20261123222552_close_portfolio_public_policy.sql', import.meta.url), 'utf8');

function grab(source, name){
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start > -1, name);
  let i = source.indexOf('{', start);
  let depth = 0;
  for(; i < source.length; i++){
    if(source[i] === '{') depth++;
    else if(source[i] === '}'){
      depth--;
      if(depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unclosed ' + name);
}

test('service worker cache includes the shared stylesheet', function(){
  const version = sw.match(/const CACHE = 'finpath-v(\d+)'/);
  assert.ok(version, 'sw.js declares a finpath-vN cache');
  assert.match(sw, new RegExp('cache finpath-v' + version[1] + '\\b'), 'header comment matches CACHE');
  assert.match(sw, /css\/finpath\.css/);
  assert.doesNotMatch(sw, new RegExp("'finpath-v" + (Number(version[1]) - 1) + "'"));
});

test('playground deflates the ending balance instead of rerunning the annuity at rate minus 3', function(){
  const fn = grab(html, 'runBacktest');
  assert.match(fn, /FPLife\.deflate\(fv,\s*0\.03,\s*years\)/);
  assert.doesNotMatch(fn, /rate\s*-\s*3/);
  const fv = fvMonthly(200, 8, 30);
  const wrong = fvMonthly(200, 5, 30);
  const today = deflate(fv, 0.03, 30);
  assert.ok(Math.abs(today - wrong) > 10000, today + ' vs ' + wrong);
  const cash = fvMonthly(200, 0, 30);
  assert.ok(Math.abs(deflate(cash, 0.03, 30) - fvMonthly(200, -3, 30)) > 1000);
});

test('a goal deadline is the local end of that calendar day', function(){
  const fn = grab(html, 'goalDeadlineMs');
  const goalDeadlineMs = vm.runInNewContext(fn + '\ngoalDeadlineMs');
  const end = goalDeadlineMs('2026-12-01');
  const local = new Date(2026, 11, 1, 23, 59, 59, 999).getTime();
  assert.equal(end, local);
  assert.ok(end > Date.parse('2026-12-01'));
  assert.ok(Number.isNaN(goalDeadlineMs('tomorrow')));
});

test('finance IQ ignores a broken saved score instead of showing NaN or null', function(){
  const fn = grab(html, 'financeIQ');
  const saved = {
    'How Credit Scores Work': { c: 2, t: 3 },
    bad: 'x',
    empty: null
  };
  const financeIQ = vm.runInNewContext(
    'function getQuizScore(){ return saved; }\n' + fn + '\nfinanceIQ',
    { saved: saved, Number: Number, isFinite: isFinite, Object: Object }
  );
  assert.equal(financeIQ(), 67);
  const box = html.slice(html.indexOf('Your overall Finance IQ'), html.indexOf('Your overall Finance IQ') + 280);
  assert.match(box, /iq == null \? '\\u2014'/);
  assert.doesNotMatch(box, /financeIQ\(\) \+ '%'/);
});

test('a second tap cannot file the same paper or live buy twice', function(){
  const fn = grab(html, 'confirmAdd');
  assert.match(fn, /if\(ADDING\) return/);
  assert.match(fn, /ADDING = true/);
  assert.match(html, /let ADDING = false/);
});

test('a slow quote cannot price the stock opened after it', function(){
  const add = grab(html, 'openAddShares');
  const detail = grab(html, 'openDetail');
  assert.match(add, /selectedStock\.ticker !== ticker\) return/);
  assert.match(detail, /selectedStock\.ticker !== ticker\) return/);
});

test('a slower portfolio or paper render cannot paint over a newer one', function(){
  assert.match(grab(html, 'renderPortfolio'), /gen !== _portfolioRenderGen\) return/);
  assert.match(grab(html, 'renderPaper'), /gen !== _paperRenderGen\) return/);
  const paper = grab(html, 'renderPaper');
  assert.match(paper, /r\.x\.price > 0 && isFinite\(price\)/);
});

test('the portfolio public policy is dropped and the anon key loses table grants', function(){
  assert.match(portfolioSql, /drop policy if exists "Users can manage their own portfolio"/);
  assert.match(portfolioSql, /revoke all on table public\.portfolio from anon/);
  assert.match(portfolioSql, /revoke execute on function public\.handle_new_user\(\)/);
  assert.match(portfolioSql, /revoke execute on function public\.rls_auto_enable\(\)/);
  assert.doesNotMatch(html, /fixes this in one purchase/);
});

function grabConst(source, name, open, close){
  const start = source.indexOf('const ' + name + ' =') > -1 ? source.indexOf('const ' + name + ' =') : source.indexOf('const ' + name + '=');
  assert.ok(start > -1, name);
  let i = source.indexOf(open, start);
  let depth = 0;
  for(; i < source.length; i++){
    if(source[i] === open) depth++;
    else if(source[i] === close){
      depth--;
      if(depth === 0) return source.slice(source.indexOf(open, start), i + 1);
    }
  }
  throw new Error('unclosed ' + name);
}

const LESSONS = vm.runInNewContext('(' + grabConst(html, 'LESSONS', '[', ']') + ')');
const QUIZZES = vm.runInNewContext('(' + grabConst(html, 'QUIZZES', '{', '}') + ')');
function lesson(name){
  const l = LESSONS.find(function(x){ return x && x.name === name; });
  assert.ok(l, name);
  return l;
}

test('crash lesson teaches steadiness instead of calling tops or buying dips', function(){
  const l = lesson('Understanding Economic Crashes');
  assert.doesNotMatch(l.desc, /see a market crash coming|benefit from it/);
  assert.doesNotMatch(l.content, /predictable pattern|price targets|at a discount|largest fortunes/);
  assert.match(l.content, /J\.P\. Morgan/);
  assert.match(l.content, /about 57%/);
  assert.match(l.content, /do not guarantee/);
});

test('international and long-term strategy lessons drop ticker picks and fixed allocations', function(){
  const intl = lesson('International Investing');
  const plan = lesson('Building a Long-Term Investment Strategy');
  for(const t of ['VEA', 'VWO', 'VXUS', 'VTI', 'BND']){
    assert.doesNotMatch(intl.content + plan.content, new RegExp('\\b' + t + '\\b'), t);
  }
  assert.doesNotMatch(intl.content, /SUGGESTED ALLOCATION|90% of their money/);
  assert.match(intl.content, /2010s/);
  assert.doesNotMatch(plan.content, /at 60%|at 30%|at 10%|drop 40%/);
  assert.match(plan.content, /rule of thumb/);
  assert.doesNotMatch(JSON.stringify(QUIZZES['International Investing']), /VEA/);
});

test('tax-loss harvesting states the two-sided wash-sale window and taxable-account scope', function(){
  const l = lesson('Tax-Loss Harvesting');
  assert.match(l.content, /30 days before or after/);
  assert.match(l.content, /61-day/);
  assert.match(l.content, /taxable brokerage account/);
  assert.match(l.content, /\$1,500 if married filing separately/);
  assert.match(l.content, /Publication 550/);
  const q = QUIZZES['Tax-Loss Harvesting'][2];
  assert.match(q.o[q.a], /before or after/);
});

test('every rewritten lesson keeps a three-question quiz with a valid answer index', function(){
  for(const name of ['Understanding Economic Crashes', 'International Investing', 'Building a Long-Term Investment Strategy', 'Tax-Loss Harvesting']){
    const qz = QUIZZES[name];
    assert.equal(qz.length, 3, name);
    for(const item of qz){
      assert.ok(item.a >= 0 && item.a < item.o.length, name);
      assert.ok(item.w.length > 20, name);
    }
  }
});

test('schools-never-teach lesson uses the same $200/month math as its quiz and drops the 7-streams claim', function(){
  const l = lesson('What Schools Never Teach You About Money');
  assert.doesNotMatch(l.content, /\$350,000|one bad month|The average millionaire has 7/);
  assert.match(l.content, /no solid data behind that number/);
  assert.match(l.content, /about \$1\.24 million/);
  assert.match(l.content, /about \$459,000/);
  assert.match(l.content, /never guaranteed/);
  assert.match(l.content, /0%, 15% or 20%/);
  const r = 0.08 / 12;
  const f = function(n){ return 200 * (Math.pow(1 + r, n) - 1) / r; };
  assert.ok(Math.abs(f(47 * 12) - 1242475) < 1000);
  assert.ok(Math.abs(f(35 * 12) - 458776) < 1000);
  const q = QUIZZES['What Schools Never Teach You About Money'][2];
  assert.match(q.o[q.a], /780k/);
});

test('income-streams lesson treats 7 streams as a myth and drops the dated 4-5% savings rate', function(){
  const l = lesson('How to Build Multiple Streams of Income');
  assert.doesNotMatch(l.content, /earning 4-5%|Start with \$500 in dividend stocks|earn forever/);
  assert.match(l.content, /no solid study/);
  assert.match(l.content, /Dividends are not guaranteed/);
  assert.match(l.content, /\$250,000 per depositor/);
  const qz = QUIZZES['How to Build Multiple Streams of Income'];
  assert.doesNotMatch(JSON.stringify(qz), /4–5% automatically|About seven/);
  assert.match(qz[0].o[qz[0].a], /no solid data/);
  assert.match(qz[2].o[qz[2].a], /changes over time/);
});

test('stock-market lesson explains index funds without a VOO buy prompt and qualifies the 10% history', function(){
  const l = lesson('How the Stock Market Actually Works');
  assert.doesNotMatch(l.content, /\bVOO\b|Buy VOO|Buy a little every month/);
  assert.match(l.content, /since 1926/);
  assert.match(l.content, /before inflation/);
  assert.match(l.content, /Trading Is Hazardous to Your Wealth/);
  assert.match(l.content, /does not recommend any specific fund/);
  const qz = QUIZZES['How the Stock Market Actually Works'];
  assert.match(qz[1].o[qz[1].a], /10%\/yr with dividends, before inflation/);
  assert.match(qz[2].o[qz[2].a], /Holds every company in an index/);
});

test('analyse-a-stock lesson is a research framework, not a buy signal', function(){
  const l = lesson('How to Analyse a Stock');
  assert.doesNotMatch(l.desc, /exact framework/);
  assert.doesNotMatch(l.content, /Before buying any stock|PEG ratio below 1 is generally undervalued|SET A TARGET PRICE|excited to pay/);
  for(const t of ['Apple', 'Coca-Cola', 'Visa', 'Meta', 'Amazon', 'Walmart', 'Microsoft']){
    assert.doesNotMatch(l.content, new RegExp('\\b' + t + '\\b'), t);
  }
  assert.match(l.content, /SPIVA/);
  assert.match(l.content, /EDGAR/);
  assert.match(l.content, /WRITE DOWN YOUR THESIS/);
  const qz = QUIZZES['How to Analyse a Stock'];
  assert.doesNotMatch(JSON.stringify(qz), /before buying any stock|buy it"\]/i);
  assert.match(qz[2].o[qz[2].a], /bargain or a business in trouble/);
});

test('v55 rewritten lessons keep three-question quizzes with valid answers and no buy prompts', function(){
  for(const name of ['What Schools Never Teach You About Money', 'How to Build Multiple Streams of Income', 'How the Stock Market Actually Works', 'How to Analyse a Stock']){
    const qz = QUIZZES[name];
    assert.equal(qz.length, 3, name);
    for(const item of qz){
      assert.ok(item.a >= 0 && item.a < item.o.length, name);
      assert.ok(item.w.length > 20, name);
      assert.doesNotMatch(item.o[item.a], /\bbuy\b/i, name);
    }
  }
});

test('the offline shell is scoped to app entry pages and its own cache', async function(){
  const listeners = {};
  const deleted = [];
  const saved = new Map();
  const scope = 'https://example.com/FinPath/';
  const currentCache = 'finpath-v' + sw.match(/const CACHE = 'finpath-v(\d+)'/)[1];
  const previousCache = 'finpath-v' + (Number(currentCache.slice('finpath-v'.length)) - 1);
  const cache = {
    put: async function(url, response){ saved.set(String(url), response); },
    match: async function(url){ return saved.get(String(url)); }
  };
  let offline = false;
  const shell = new Response('FinPath app', { headers: { 'content-type': 'text/html' } });
  vm.runInNewContext(sw, {
    URL, Response,
    self: {
      registration: { scope },
      clients: { claim: async function(){} },
      addEventListener: function(event, fn){ listeners[event] = fn; }
    },
    caches: {
      open: async function(){ return cache; },
      keys: async function(){ return [previousCache, currentCache, 'another-app']; },
      delete: async function(key){ deleted.push(key); }
    },
    fetch: async function(){
      if(offline) throw new Error('offline');
      return shell;
    }
  });
  let activation;
  listeners.activate({ waitUntil: function(task){ activation = task; } });
  await activation;
  assert.deepEqual(deleted, [previousCache]);

  function request(url, mode){
    let response;
    listeners.fetch({ request: { url, mode, method: 'GET' }, respondWith: function(task){ response = task; } });
    return response;
  }
  assert.equal(await request(scope + '?p=share', 'navigate'), shell);
  assert.equal(request(scope + 'unrelated.html', 'navigate'), undefined);
  assert.equal(request(scope + 'unlisted.json', 'cors'), undefined);
  assert.equal(request('https://api.example.com/quotes', 'cors'), undefined);
  offline = true;
  assert.equal(await (await request(scope, 'navigate')).text(), 'FinPath app');
});

test('intelligence sync keeps local changes made during the pull and a failed push', async function(){
  const source = readFileSync(new URL('../sync/boot.js', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('function refreshLocal(){'), source.indexOf('function enqueue(){'));
  const ctx = { userId: 'learner' };
  let progress = [];
  let pulled;
  let status = '';
  let active = true;
  const sync = vm.runInNewContext(code + '\nsyncNow', {
    cloudCtx: function(){ return ctx; },
    sameAccount: function(){ return active; },
    collectLocal: function(){ return { progress }; },
    observeStudy: function(){},
    pullRemote: function(){ return new Promise(function(resolve){ pulled = resolve; }); },
    syncCollections: function(input){ return input; },
    applyMerged: function(local, plan){ progress = [...plan.local.progress, ...plan.remote.progress]; },
    pushBatches: async function(){
      progress = [...progress, 'during-push'];
      throw new Error('offline');
    },
    setStatus: function(text){ status = text; }
  });
  const run = sync();
  progress = ['during-pull'];
  pulled({ progress: ['cloud'] });
  await run;
  assert.deepEqual(progress, ['during-pull', 'cloud', 'during-push']);
  assert.match(status, /account didn’t update/);

  const switching = sync();
  active = false;
  pulled({ progress: ['previous-account'] });
  await switching;
  assert.deepEqual(progress, ['during-pull', 'cloud', 'during-push']);
});

test('glossary term popups are announced to screen readers and reset when closed', async function(){
  assert.match(html, /aria-live="polite" aria-atomic="true" id="termAnnounce" class="sr-only"/);
  assert.doesNotMatch(html, /class="term" role="button" tabindex="0" data-term=/, 'every static term starts collapsed');
  const nodes = {};
  function el(){
    const attrs = {};
    return {
      style: {}, textContent: '', innerHTML: '',
      setAttribute: function(k, v){ attrs[k] = String(v); },
      getAttribute: function(k){ return k in attrs ? attrs[k] : null; },
      removeAttribute: function(k){ delete attrs[k]; },
      getBoundingClientRect: function(){ return { left: 40, bottom: 120 }; },
      remove: function(){ if(nodes[this.id] === this) delete nodes[this.id]; }
    };
  }
  const announce = el(); nodes.termAnnounce = announce;
  const ctx = {
    window: { innerWidth: 400, innerHeight: 800 },
    document: {
      getElementById: function(id){ return nodes[id] || null; },
      createElement: function(){ return el(); },
      body: { appendChild: function(n){ nodes[n.id] = n; } },
      addEventListener: function(){}
    },
    setTimeout: function(fn){ fn(); },
    escapeHtml: function(s){ return String(s); },
    lookupTerm: function(t){ return t === 'APY' ? 'Annual percentage yield.' : null; }
  };
  vm.runInNewContext('let _termAnchor = null;\n' + grab(html, 'showTerm') + '\n' + grab(html, 'hideTerm') + '\nthis.showTerm = showTerm; this.hideTerm = hideTerm;', ctx);
  const term = el();
  ctx.showTerm({ stopPropagation: function(){}, currentTarget: term }, 'APY');
  assert.equal(nodes.termPop.getAttribute('role'), 'tooltip');
  assert.equal(term.getAttribute('aria-expanded'), 'true');
  assert.equal(term.getAttribute('aria-describedby'), 'termPop');
  assert.equal(announce.textContent, 'APY: Annual percentage yield.');
  assert.equal(nodes.termPop.style.top, '128px', 'keyboard-opened popup sits under its term');
  ctx.hideTerm();
  assert.equal(nodes.termPop, undefined);
  assert.equal(term.getAttribute('aria-expanded'), 'false');
  assert.equal(term.getAttribute('aria-describedby'), null);
});

test('lesson calculator fields are labelled, results are announced, and quiz feedback takes focus', function(){
  const ctx = {};
  vm.runInNewContext(grab(html, 'calculatorFor') + '\nthis.calculatorFor = calculatorFor;', ctx);
  ['Compound Interest', 'Renting vs Buying', 'Understanding Your Paycheck', 'How Credit Scores Work', 'Understanding Dividends'].forEach(function(name){
    const box = ctx.calculatorFor(name);
    const ids = Array.from(box.matchAll(/<input id="(\w+)"/g), function(m){ return m[1]; });
    assert.ok(ids.length >= 3, name + ' has inputs');
    ids.forEach(function(id){ assert.ok(box.includes('<label for="' + id + '">'), name + ' labels ' + id); });
    assert.match(box, /class="calc-out" id="\w+" role="status" aria-live="polite"/, name + ' result is a live region');
  });
  const answer = grab(html, 'answerQuiz');
  assert.match(answer, /why\.focus\(\)/);
  assert.match(html, /id="quizWhy" tabindex="-1"/);
});

test('credit score lesson drops follow-you-for-life and never-close claims and sources its weights', function(){
  const l = lesson('How Credit Scores Work');
  assert.doesNotMatch(l.desc + l.content, /follow you for life|determined almost entirely|Never close your oldest card|saves you more money over your lifetime/);
  assert.match(l.content, /FICO's published general guide/);
  assert.match(l.content, /about seven years/);
  assert.match(l.content, /AnnualCreditReport\.com/);
  assert.match(l.content, /do not see the score itself/);
  assert.match(l.content, /no one can promise a number/);
  const qz = QUIZZES['How Credit Scores Work'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.doesNotMatch(JSON.stringify(qz), /never close your oldest card/i);
  assert.match(qz[2].o[qz[2].a], /seven years/);
});

test('assets vs liabilities lesson uses the real definitions and drops the home-is-not-an-asset and every-wealthy-person claims', function(){
  const l = lesson('Assets vs Liabilities: The Rule That Changes Everything');
  assert.doesNotMatch(l.desc + l.content, /HOME IS NOT AN ASSET|CAR IS NOT AN ASSET|every wealthy person in history|Not by earning more|separates the rich from everyone else/);
  assert.match(l.content, /NET WORTH = ASSETS − LIABILITIES/);
  assert.match(l.content, /A home you own is an asset, and the mortgage on it is a liability/);
  assert.match(l.content, /not the accounting definition/);
  assert.match(l.content, /dividends are not guaranteed/);
  assert.match(l.content, /Good Debt vs Bad Debt/);
  assert.match(l.content, /not a recommendation to buy or sell/);
  assert.ok(LESSONS.some(function(x){ return x && x.name === 'Good Debt vs Bad Debt'; }));
  const qz = QUIZZES['Assets vs Liabilities: The Rule That Changes Everything'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.doesNotMatch(JSON.stringify(qz), /isn't the home you live in an asset|puts money in your pocket/);
  assert.match(qz[0].o[qz[0].a], /minus everything you owe/);
  assert.match(qz[1].o[qz[1].a], /home is an asset and the mortgage is a liability/);
});

test('inflation lesson teaches real return and trade-offs instead of exactly-what-to-do claims', function(){
  const l = lesson('How Inflation Works and How to Beat It');
  assert.doesNotMatch(l.desc + l.content, /exactly what to do|silent tax that nobody votes for|only buys about \$55|The enemy is doing nothing|you are getting poorer every year/);
  assert.match(l.content, /REAL RETURN = YOUR RETURN − INFLATION/);
  assert.match(l.content, /roughly 6–7% after inflation/);
  assert.match(l.content, /not a promise/);
  assert.match(l.content, /up to \$10,000 a year per person/);
  assert.match(l.content, /last 3 months of interest/);
  assert.match(l.content, /No single investment beats inflation every year/);
  assert.match(l.content, /not a recommendation to buy or sell/);
  const qz = QUIZZES['How Inflation Works and How to Beat It'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.doesNotMatch(JSON.stringify(qz), /A tax you vote for/);
  assert.match(qz[2].o[qz[2].a], /losing about 2% of its buying power/);
});

test('good vs bad debt lesson teaches real costs and risks instead of absolute borrowing rules', function(){
  const l = lesson('Good Debt vs Bad Debt');
  assert.doesNotMatch(l.desc + l.content, /keeps people from building wealth|while appreciating|designed to make you spend more|cheap money that lets you invest elsewhere|under any circumstances|destroy wealth faster/);
  assert.match(l.content, /WHAT DEBT REALLY COSTS/);
  assert.match(l.content, /costs around \$250 in interest/);
  assert.match(l.content, /very hard to get rid of, even in bankruptcy/);
  assert.match(l.content, /Leverage magnifies gains and losses/);
  assert.match(l.content, /QUESTIONS TO ASK BEFORE YOU BORROW/);
  assert.match(l.content, /a general guide, not a rule/);
  assert.match(l.content, /not a recommendation to take on or pay off any specific loan/);
  const qz = QUIZZES['Good Debt vs Bad Debt'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.doesNotMatch(JSON.stringify(qz), /Refinanced into crypto|guaranteed 20% return/);
  assert.match(qz[0].o[qz[0].a], /credit card balance carried month to month/);
  assert.match(qz[2].o[qz[2].a], /no guaranteed return/);
});

test('50/30/20 budgeting lesson labels the split as a general guide and teaches how to adjust it', function(){
  const l = lesson('How to Actually Budget: The 50/30/20 Rule');
  assert.doesNotMatch(l.desc + l.content, /Most people fail at budgeting|the difference between building wealth and running in place|The less you think about it after that the better|either need to earn more or cut costs/);
  assert.match(l.content, /A GENERAL GUIDE, NOT A RULE YOU MUST HIT/);
  assert.match(l.content, /All Your Worth/);
  assert.match(l.content, /\$1,000 for needs, \$600 for wants and \$400 for the future/);
  assert.match(l.content, /does not mean you failed/);
  assert.match(l.content, /60\/30\/10 or 70\/20\/10/);
  assert.match(l.content, /OTHER WAYS TO BUDGET/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not a recommendation for how to split your own money/);
  const qz = QUIZZES['How to Actually Budget: The 50/30/20 Rule'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.equal(qz[1].o[qz[1].a], '$400');
  assert.match(qz[2].o[qz[2].a], /Costs are high compared with income/);
  assert.doesNotMatch(JSON.stringify(qz), /Weak willpower/);
});

test('emergency fund lesson labels the 3-6 month guide, teaches where to keep it, and drops absolute rules', function(){
  const l = lesson('Emergency Funds: The Foundation of Everything');
  assert.doesNotMatch(l.desc + l.content, /Before you invest a single dollar|The one account everyone needs|Non-negotiable|begin investing aggressively|at the worst possible moment/);
  assert.match(l.content, /HOW MUCH \(A GENERAL GUIDE, NOT A RULE\)/);
  assert.match(l.content, /essentials of \$2,000 a month → a full fund of about \$6,000 to \$12,000/);
  assert.match(l.content, /about \$1,300 a year \(26 × \$50\)/);
  assert.match(l.content, /\$250,000 per depositor, per bank, per ownership category/);
  assert.match(l.content, /about 34% in roughly a month in early 2020/);
  assert.match(l.content, /WHAT COUNTS AS AN EMERGENCY/);
  assert.match(l.content, /any employer 401\(k\) match/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not a recommendation of a specific bank, account or amount/);
  const qz = QUIZZES['Emergency Funds: The Foundation of Everything'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /\$6,000 to \$12,000/);
  assert.match(qz[2].o[qz[2].a], /general guide, not a strict rule/);
  assert.doesNotMatch(JSON.stringify(qz), /Why build it BEFORE investing|Crypto"\]/);
});

test('20s money mistakes lesson drops absolute rules and brand picks and teaches realistic fixes', function(){
  const l = lesson('How to Avoid the 5 Most Expensive Money Mistakes People Make in Their 20s');
  assert.doesNotMatch(l.desc + l.content, /non-negotiable|wealth destroyer|paid-off Honda|Always contribute|the five mistakes that cost the most|more than 15% of your gross/);
  assert.match(l.content, /about 2\.4 times less/);
  assert.match(l.content, /\$1,000 invested at 22 grows to about \$18,300 by 65/);
  assert.match(l.content, /about 26 months with roughly \$770 in interest/);
  assert.match(l.content, /about 12 months with roughly \$350 in interest/);
  assert.match(l.content, /vesting/);
  assert.match(l.content, /20\/4\/10 \(a general guide, not a rule\)/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not a recommendation of a specific account, investment, card or car/);
  const qz = QUIZZES['How to Avoid the 5 Most Expensive Money Mistakes People Make in Their 20s'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /about 2\.4 times more/);
  assert.match(qz[1].o[qz[1].a], /About 12 months/);
  assert.match(qz[2].o[qz[2].a], /vesting/);
  assert.doesNotMatch(JSON.stringify(qz), /~4x more|Time in the market matters more than the amount/);
});

test('financial goals lesson drops the named fund and absolute claims and teaches adjustable, worked goals', function(){
  const l = lesson('How to Set Financial Goals That Actually Work');
  assert.doesNotMatch(l.desc + l.content, /VOO|These never work|exactly three|financial dreams|Every financial goal needs/);
  assert.match(l.content, /SMART GOALS \(A COMMON FRAMEWORK, NOT A RULE\)/);
  assert.match(l.content, /1981 Management Review article by George T\. Doran/);
  assert.match(l.content, /\$50 from each paycheck \(every two weeks\).*about \$1,300 in a year/);
  assert.match(l.content, /about 12 months with roughly \$350 in interest/);
  assert.match(l.content, /\$1,200 in 12 months is \$100 a month, about \$23 a week, or about \$3\.30 a day/);
  assert.match(l.content, /no return is guaranteed/);
  assert.match(l.content, /a general guide, not a rule; some people prefer one goal at a time/);
  assert.match(l.content, /WHEN A GOAL ISN'T WORKING/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not a recommendation of a specific account, investment or savings target/);
  const qz = QUIZZES['How to Set Financial Goals That Actually Work'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /\$100 a month, about \$23 a week/);
  assert.match(qz[1].o[qz[1].a], /about \$1,300 in a year/);
  assert.match(qz[2].o[qz[2].a], /stocks can drop a lot in a year or two/);
  assert.doesNotMatch(JSON.stringify(qz), /VOO|specific fund/);
});

test('salary negotiation lesson drops promises and absolutes and teaches researched, realistic asks', function(){
  const l = lesson('How to Negotiate Your Salary (And Why Most People Never Do)');
  assert.doesNotMatch(l.desc + l.content, /Studies consistently show|highest-paid conversation|will not be rescinded|never a reason to pull|Employers expect negotiation\.|hundreds of thousands to your lifetime/);
  assert.match(l.content, /WHY THE STARTING NUMBER MATTERS \(AN ILLUSTRATION, NOT A PROMISE\)/);
  assert.match(l.content, /Over 30 years that adds up to about \$238,000 more in total pay before taxes\. Over 40 years, about \$377,000/);
  assert.match(l.content, /\$3,000 a year more: about \$250 a month, or about \$115 per two-week paycheck, before taxes/);
  assert.match(l.content, /WHEN THERE MAY BE LITTLE ROOM/);
  assert.match(l.content, /Occupational Employment and Wage Statistics \(OEWS\)/);
  assert.match(l.content, /CAN AN OFFER BE PULLED\?\nIt is uncommon after a polite, reasonable ask/);
  assert.match(l.content, /retirement match, and its vesting schedule/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not a recommendation of a specific salary, employer or negotiating tactic/);
  const gap = (y) => 5000 * (Math.pow(1.03, y) - 1) / 0.03;
  assert.equal(Math.round(gap(30) / 1000), 238);
  assert.equal(Math.round(gap(40) / 1000), 377);
  assert.equal(Math.round(3000 / 26), 115);
  const qz = QUIZZES['How to Negotiate Your Salary (And Why Most People Never Do)'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /about \$250 a month, or about \$115 per two-week paycheck/);
  assert.match(qz[1].o[qz[1].a], /BLS wage data/);
  assert.match(qz[2].o[qz[2].a], /accept if the offer still works for you/);
  assert.doesNotMatch(JSON.stringify(qz), /highest-paid conversation|\$200k\+/);
});

test('building credit lesson drops exact-path and brand picks and teaches realistic, age-aware steps', function(){
  const l = lesson('Building Credit From Zero: A Step by Step Guide');
  assert.doesNotMatch(l.desc + l.content, /the exact path|Discover, Capital One|Nothing else\.|Never carry a balance|solid score in about a year/);
  assert.match(l.content, /IF YOU ARE UNDER 18:/);
  assert.match(l.content, /under 21 federal law requires that you show your own income or have a co-signer/);
  assert.match(l.content, /their late payments or high balances can show up on your report too/);
  assert.match(l.content, /Utilization: \$15 \/ \$200 = 7\.5% of your limit/);
  assert.match(l.content, /reports to all three credit bureaus/);
  assert.match(l.content, /up to 7 years/);
  assert.match(l.content, /no one can promise a number/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not a recommendation of a specific card, bank or credit product/);
  assert.equal(15 / 200 * 100, 7.5);
  const qz = QUIZZES['Building Credit From Zero: A Step by Step Guide'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /authorized user/);
  assert.match(qz[1].o[qz[1].a], /about 7\.5% of your limit and pay no interest/);
  assert.match(qz[2].o[qz[2].a], /after any balance you owe is paid/);
  assert.doesNotMatch(JSON.stringify(qz), /Banks hate young people/);
});

test('first credit card lesson drops brand picks and save-thousands claims and teaches real costs', function(){
  const l = lesson('How to Choose Your First Credit Card');
  assert.doesNotMatch(l.desc + l.content, /save you thousands|BEST FIRST CARDS|Chase Freedom|Discover it|Quicksilver|is enough to start a credit history/);
  assert.match(l.content, /Under 21, federal law requires that you show your own income or have a co-signer/);
  assert.match(l.content, /hard inquiry/);
  assert.match(l.content, /about \$6,333 of spending a year/);
  assert.match(l.content, /about \$10 in interest per month/);
  assert.match(l.content, /Under 30% is a common general guide/);
  assert.match(l.content, /up to 7 years/);
  assert.match(l.content, /no one can promise a score or a timeline/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not a recommendation of a specific card, bank or credit product/);
  assert.equal(Math.round(95 / 0.015), 6333);
  assert.equal(500 * 0.24 / 12, 10);
  assert.equal(Math.round(100 * 12 * 0.015), 18);
  const qz = QUIZZES['How to Choose Your First Credit Card'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /About \$10/);
  assert.match(qz[1].o[qz[1].a], /About \$6,333/);
  assert.match(qz[2].o[qz[2].a], /one card at a time/);
});

test('paycheck lesson drops blanket 20-35% and always-match claims and teaches worked stub math and 1099 basics', function(){
  const l = lesson('Understanding Your Paycheck: Where Does the Money Go?');
  assert.doesNotMatch(l.desc + l.content, /Breaking down every deduction|Most people look at a paycheck and feel lost|For most people the gap is about 20–35%|contribute at least enough to get all of it/);
  assert.match(l.content, /\$1,000 in gross pay/);
  assert.match(l.content, /-\$62\.00/);
  assert.match(l.content, /-\$14\.50/);
  assert.match(l.content, /-\$76\.50/);
  assert.match(l.content, /about \$883\.50/);
  assert.match(l.content, /IRS Tax Withholding Estimator/);
  assert.match(l.content, /annual cap/);
  assert.match(l.content, /vesting schedule/);
  assert.match(l.content, /1099/);
  assert.match(l.content, /15\.3%/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not personal tax, legal or benefits advice/);
  assert.equal(1000 * 0.062, 62);
  assert.equal(1000 * 0.0145, 14.5);
  assert.equal(1000 - 76.5 - 40, 883.5);
  const qz = QUIZZES['Understanding Your Paycheck: Where Does the Money Go?'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /\$76\.50/);
  assert.match(qz[1].o[qz[1].a], /review your W-4/);
  assert.match(qz[2].o[qz[2].a], /No taxes are withheld/);
  assert.doesNotMatch(JSON.stringify(qz), /Only rich states charge it/);
});

test('psychology of money lesson drops unsourced 80/20 and zero-willpower claims and teaches sourced biases and realistic habits', function(){
  const l = lesson('The Psychology of Money: Why Smart People Make Bad Financial Decisions');
  assert.doesNotMatch(l.desc + l.content, /cost people thousands every year|80% behaviour and 20% knowledge|requires zero willpower|Every time income rises, spending rises/);
  assert.match(l.content, /Kahneman and Amos Tversky/);
  assert.match(l.content, /Prospect Theory, 1979/);
  assert.match(l.content, /\$1,000 in a broad index fund/);
  assert.match(l.content, /\$200 loss/);
  assert.match(l.content, /24% APR/);
  assert.match(l.content, /would I buy it again/);
  assert.match(l.content, /FOMO AND HERD MENTALITY/);
  assert.match(l.content, /\$200 a month/);
  assert.match(l.content, /overdraft fee/);
  assert.match(l.content, /24 to 72 hours/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not personal financial, investment or tax advice/);
  assert.equal(1000 * 0.2, 200);
  const qz = QUIZZES['The Psychology of Money: Why Smart People Make Bad Financial Decisions'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /buy this stock again/);
  assert.match(qz[1].o[qz[1].a], /more strongly than the pleasure of an equal gain/);
  assert.match(qz[2].o[qz[2].a], /Put part of the raise/);
  assert.doesNotMatch(JSON.stringify(qz), /80% behaviour/);
});

test('financial news lesson drops sweeping anti-media claims and stale 2026 red flag, and teaches points-vs-percentages and primary sources', function(){
  const l = lesson('How to Read a Financial News Article Without Being Misled');
  assert.doesNotMatch(l.desc + l.content, /The media is not trying to help you invest well|ignore most financial media entirely|timing articles are almost always wrong|double in 2026/);
  assert.match(l.content, /400 ÷ 40,000 = 1\.0%/);
  assert.match(l.content, /4\.0% move/);
  assert.match(l.content, /FTC requires clear disclosure/);
  assert.match(l.content, /EDGAR database \(sec\.gov\)/);
  assert.match(l.content, /Bureau of Labor Statistics \(bls\.gov\)/);
  assert.match(l.content, /SEC Form 13F/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not personal investment or media advice/);
  assert.equal(400 / 40000, 0.01);
  assert.equal(400 / 10000, 0.04);
  const qz = QUIZZES['How to Read a Financial News Article Without Being Misled'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /1% \(400 ÷ 40,000\)/);
  assert.match(qz[1].o[qz[1].a], /sec\.gov/);
  assert.match(qz[2].o[qz[2].a], /double next year/);
  assert.doesNotMatch(JSON.stringify(qz), /double in 2026|Panic/);
});

test('taxes lesson drops blanket 401(k) directive and adds worked 2026 marginal-bracket, capital-gains, earned-income and HSA accuracy', function(){
  const l = lesson('The Truth About Taxes');
  assert.doesNotMatch(l.desc + l.content, /How to legally keep more of your money|contribute at least enough to get all of it|most tax-advantaged account most people can open/);
  assert.match(l.content, /\$16,100/);
  assert.match(l.content, /\$33,900/);
  assert.match(l.content, /\$3,820/);
  assert.match(l.content, /7\.6%/);
  assert.match(l.content, /\$49,450/);
  assert.match(l.content, /\$120 \(12%\)/);
  assert.match(l.content, /\$24,500/);
  assert.match(l.content, /Roth 401\(k\)/);
  assert.match(l.content, /\$7,500/);
  assert.match(l.content, /capped at your earned income/);
  assert.match(l.content, /claimed as a dependent/);
  assert.match(l.content, /California and New Jersey/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not personal tax, legal, or financial advice/);
  const taxable = 50000 - 16100;
  const tax = 12400 * 0.10 + (taxable - 12400) * 0.12;
  assert.equal(taxable, 33900);
  assert.equal(tax, 3820);
  assert.equal(Math.round((tax / 50000) * 1000) / 10, 7.6);
  assert.equal(1000 * 0.12, 120);
  const qz = QUIZZES['The Truth About Taxes'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /\$3,820/);
  assert.match(qz[1].o[qz[1].a], /\$2,000/);
  assert.match(qz[2].o[qz[2].a], /Only when you sell at a profit/);
  assert.doesNotMatch(JSON.stringify(qz), /A company car|Always contribute at least enough/);
});

test('compound interest lesson drops clickbait subtitle and adds worked simple-vs-compound, debt, fee and Rule of 72 accuracy', function(){
  const l = lesson('The Power of Compound Interest');
  assert.equal(l.name, 'The Power of Compound Interest');
  assert.doesNotMatch(l.desc + l.content, /beats starting at 30 by hundreds of thousands|Fidelity, Schwab, or Vanguard|The best day to start was earlier/);
  assert.match(l.desc, /debt and fees/);
  assert.match(l.content, /hypothetical illustration/);
  assert.match(l.content, /not a guaranteed or promised return/);
  assert.match(l.content, /\$1,102\.50/);
  assert.match(l.content, /\$1,628\.89/);
  assert.match(l.content, /about \$1\.24 million/);
  assert.match(l.content, /about \$459,000/);
  assert.match(l.content, /never "too late."/);
  assert.match(l.content, /about \$81,000/);
  assert.match(l.content, /about 11\.9/);
  assert.match(l.content, /about \$1,268/);
  assert.match(l.content, /about \$74,000/);
  assert.match(l.content, /about \$57,400/);
  assert.match(l.content, /under 18/);
  assert.match(l.content, /TRADE-OFFS TO KNOW/);
  assert.match(l.content, /not personal financial or investment advice/);
  // Simple vs. compound on $1,000 at 5%
  assert.equal(1000 + 1000 * 0.05 * 2, 1100);
  assert.equal(Math.round(1000 * Math.pow(1.05, 2) * 100) / 100, 1102.5);
  assert.equal(Math.round(1000 * Math.pow(1.05, 10) * 100) / 100, 1628.89);
  // Monthly-contribution illustrations (end-of-month deposits)
  assert.equal(Math.round(fvMonthly(200, 8, 47)), 1242475);
  assert.equal(Math.round(fvMonthly(200, 8, 35)), 458776);
  assert.equal(Math.round(fvMonthly(100, 7, 25)), 81007);
  assert.equal(Math.round(fvMonthly(100, 7, 35)), 180105);
  // Rule of 72, card debt, fees
  assert.equal(72 / 6, 12);
  assert.equal(Math.round(Math.log(2) / Math.log(1.06) * 10) / 10, 11.9);
  assert.equal(Math.round(1000 * Math.pow(1 + 0.24 / 12, 12)), 1268);
  assert.equal(Math.round(10000 * Math.pow(1.069, 30)), 74017);
  assert.equal(Math.round(10000 * Math.pow(1.06, 30)), 57435);
  const qz = QUIZZES['The Power of Compound Interest'];
  assert.equal(qz.length, 3);
  for(const item of qz){
    assert.ok(item.a >= 0 && item.a < item.o.length);
    assert.ok(item.w.length > 20);
  }
  assert.match(qz[0].o[qz[0].a], /\$1,102\.50/);
  assert.match(qz[1].o[qz[1].a], /About 12 years/);
  assert.match(qz[2].o[qz[2].a], /\$1,268/);
  assert.doesNotMatch(JSON.stringify(qz), /Who wins|second best|Ideal stock count|Neither beats inflation/);
});
