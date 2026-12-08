/**
 * GoatCounter outbound (out-host) and same-site download (dl-file) clicks.
 * Run: node tests/outbound-click-tracking.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');

function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '.git' || ent.name === 'node_modules') continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, acc);
    else if (ent.name.endsWith('.html')) acc.push(p);
  }
  return acc;
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name);
  assert.ok(start >= 0, 'missing function ' + name);
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced ' + name);
}

function extractScriptContaining(html, token) {
  const at = html.indexOf(token);
  assert.ok(at >= 0, 'missing ' + token);
  const start = html.lastIndexOf('<script>', at);
  const end = html.indexOf('</script>', at);
  assert.ok(start >= 0 && end > start);
  return html.slice(start + '<script>'.length, end);
}

function stripScripts(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

function visibleWithoutKit(html) {
  return stripScripts(html)
    .replace(/<div class="offer" data-cta="pest-kit">[\s\S]*?<\/div>/g, '')
    .replace(/ Need the full kit\? <a [^>]*>Records &amp; Compliance Kit \(\$12\)<\/a>\./, '');
}

function gumroadListener(html) {
  const start = html.indexOf('document.addEventListener(\'click\',function(e){var a=e.target&&e.target.closest?e.target.closest(\'a[href*="gumroad.com"]\')');
  assert.ok(start >= 0, 'missing gumroad listener');
  const end = html.indexOf('},true);', start);
  return html.slice(start, end + '},true);'.length);
}

function decodeAttr(href) {
  return href.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function hrefsIn(html) {
  const out = [];
  const re = /<a\b[^>]*\bhref="([^"]+)"/gi;
  let m;
  while ((m = re.exec(html))) out.push(decodeAttr(m[1]));
  return out;
}

const htmlFiles = walk(root);
const tracked = htmlFiles.filter((f) => fs.readFileSync(f, 'utf8').includes('data-goatcounter'));
assert.equal(tracked.length, 28, 'expected 28 GoatCounter pages');

const bodies = tracked.map((f) => fs.readFileSync(f, 'utf8'));
const fns = bodies.map((html) => extractFunction(html, 'omClickPath'));
for (const fn of fns) assert.equal(fn, fns[0], 'omClickPath drifted between pages');
for (const html of bodies) {
  assert.equal(html.split('function omClickPath').length - 1, 1);
  assert.ok(html.includes('/* Vendor outbound clicks (out-host) and same-site downloads (dl-file).'));
  assert.ok(!html.includes('</script>\n(function(){\nfunction omClickPath'), 'listener must sit in the GoatCounter script');
}

const omClickPath = vm.runInNewContext(fns[0] + '\nomClickPath;', { URL, decodeURIComponent });
const recordsPage = 'https://orvianmarketplace.com/software-guides/pesticide-application-records-by-state.html';
const githubPage = 'https://jhodges3401-code.github.io/software-guides/best-pest-control-software.html';

const cases = [
  ['assets/pesticide-application-log.xlsx', recordsPage, 'dl-pesticide-application-log.xlsx'],
  ['assets/pesticide-application-log.xlsx#sheet', recordsPage, 'dl-pesticide-application-log.xlsx'],
  ['assets/pesticide-application-log.xlsx?v=2', recordsPage, 'dl-pesticide-application-log.xlsx'],
  ['page.html?file=report.pdf', recordsPage, null],
  ['files/guide.pdf', recordsPage, 'dl-guide.pdf'],
  ['export.csv?dl=1', recordsPage, 'dl-export.csv'],
  ['legacy.xls', recordsPage, null],
  ['https://gorilladesk.com/pricing/', recordsPage, 'out-gorilladesk.com'],
  ['https://www.housecallpro.com/pricing/', recordsPage, 'out-housecallpro.com'],
  ['https://www.getjobber.com/pricing/', recordsPage, 'out-getjobber.com'],
  ['https://www.texasagriculture.gov/foo', recordsPage, null],
  ['https://www.law.cornell.edu/regulations/texas/4-Tex-Admin-Code-SS-7-144', recordsPage, null],
  ['https://www.clemson.edu/public/regulatory/pesticide-regulation/licensing/', recordsPage, null],
  ['https://oisc.purdue.edu/pesticide/businesses/licensing', recordsPage, null],
  ['https://up.codes/s/commercial-kitchen-hoods', recordsPage, null],
  ['https://npic.orst.edu/reg/state_agencies.html', recordsPage, null],
  ['https://jhodges6.gumroad.com/l/food-truck-menu-costing?utm_source=x', recordsPage, null],
  ['https://www.etsy.com/listing/123/thing', recordsPage, null],
  ['https://orvianmarketplace.com/privacy.html', githubPage, null],
  ['https://orvianmarketplace.com/software-guides/assets/pesticide-application-log.xlsx', githubPage, 'dl-pesticide-application-log.xlsx'],
  ['https://example.github.io/tool', recordsPage, 'out-example.github.io'],
  ['https://www.legislation.gov.uk/id/uksi/2005/1541', recordsPage, null],
  ['https://docinfofiles.nfpa.org/files/x.pdf', recordsPage, null],
  ['https://nfpanorm.com/wp-content/preview/96%202024.pdf', recordsPage, null],
  ['https://r2.gatilab.com/wp-content/uploads/2026/08/client-communication-swipe-file.pdf', recordsPage, 'out-r2.gatilab.com'],
  ['https://ars.apps.lara.state.mi.us/AdminCode/DownloadAdminCodeFile?FileName=R+285.636.1+to+R+285.636.17.pdf', recordsPage, null],
  ['https://content.ces.ncsu.edu/interpreting-freezefrost-probabilities-from-the-national-centers-for-environmental-information', recordsPage, 'out-content.ces.ncsu.edu'],
  ['https://www.thebesa.com/besa-toolkit/tr19', recordsPage, 'out-thebesa.com'],
  ['https://connecteam.com/pricing', recordsPage, 'out-connecteam.com'],
  ['https://www.waveapps.com/', recordsPage, 'out-waveapps.com'],
  ['https://gc.zgo.at/count.js', recordsPage, null],
  ['https://www.goatcounter.com/help', recordsPage, null],
  ['mailto:hi@example.gov', recordsPage, null],
  ['#table', recordsPage, null],
  ['client-onboarding-checklist.xlsx', 'https://orvianmarketplace.com/client-onboarding-checklist-template/', 'dl-client-onboarding-checklist.xlsx']
];

for (const [href, base, expected] of cases) {
  assert.strictEqual(omClickPath(href, base), expected, href);
}

const OFFICIAL = /(?:^|\.)gov$|(?:^|\.)gov\.[a-z][a-z]$|\.us$|legis|law\.|(?:^|\.)codes\.|cornell|justia|admincode|flrules|revisor|pacodeandbulletin|(?:^|\.)nfpa\.org$|(?:^|\.)nfpanorm\.com$|(?:^|\.)up\.codes$|(?:^|\.)oisc\.purdue\.edu$|(?:^|\.)clemson\.edu$|(?:^|\.)npic\.orst\.edu$|(?:^|\.)gumroad\.com$|(?:^|\.)etsy\.com$|(?:^|\.)goatcounter\.com$|(?:^|\.)zgo\.at$/;
const trackedHosts = new Set();

for (const file of tracked) {
  const rel = path.relative(root, file);
  const html = fs.readFileSync(file, 'utf8');
  const old = execSync('git show main:' + rel, { cwd: root, encoding: 'utf8' });
  assert.equal(visibleWithoutKit(html), stripScripts(old), 'visible markup changed in ' + rel);
  assert.equal(gumroadListener(html).replace(',"pest-records-kit":"Pest Records Kit"', ''), gumroadListener(old), 'gumroad listener changed in ' + rel);
  assert.equal((html.match(/G-F3QH6E9QR7/g) || []).length, (old.match(/G-F3QH6E9QR7/g) || []).length);
  assert.equal((html.match(/consent\.js/g) || []).length, (old.match(/consent\.js/g) || []).length);
  const etsyRe = /<script>document\.addEventListener\('click',function\(e\)\{var a=e\.target&&e\.target\.closest\?e\.target\.closest\('a\[href\*="etsy\.com\/listing"\]'\)[\s\S]*?<\/script>/;
  assert.equal(JSON.stringify(html.match(etsyRe)), JSON.stringify(old.match(etsyRe)), 'etsy listener changed in ' + rel);

  const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1]
    || 'https://orvianmarketplace.com/' + rel;
  for (const href of hrefsIn(html)) {
    let abs;
    try { abs = new URL(href, canonical); } catch (err) { continue; }
    if (abs.protocol !== 'http:' && abs.protocol !== 'https:') continue;
    const got = omClickPath(href, canonical);
    const host = abs.hostname.replace(/^www\./, '').toLowerCase();
    if (got == null) continue;
    assert.ok(!/[?#]/.test(got), got + ' from ' + href);
    if (got.startsWith('dl-')) {
      assert.match(got, /^dl-.+\.(xlsx|csv|pdf)$/i);
      const same = host === 'orvianmarketplace.com' || host === 'jhodges3401-code.github.io';
      assert.ok(same, 'download counted off-site: ' + href);
    } else {
      assert.equal(got, 'out-' + host, href);
      assert.ok(!OFFICIAL.test(host), 'official or shop host counted: ' + host + ' in ' + rel);
      assert.ok(!got.startsWith('out-www.'), got);
      trackedHosts.add(host);
    }
  }
}

for (const host of ['gorilladesk.com', 'housecallpro.com', 'getjobber.com', 'pocomos.com', 'connecteam.com', 'waveapps.com']) {
  assert.ok(trackedHosts.has(host), 'missing live outbound host ' + host);
}
for (const file of ['dl-pesticide-application-log.xlsx', 'dl-client-onboarding-checklist.xlsx']) {
  assert.ok(cases.some((c) => c[2] === file));
}

const google = fs.readFileSync(path.join(root, 'google0eb8f0c0b48344a8.html'), 'utf8');
assert.ok(!google.includes('omClickPath'));
assert.ok(!google.includes('data-goatcounter'));
const consent = fs.readFileSync(path.join(root, 'assets/consent.js'), 'utf8');
assert.ok(!consent.includes('omClickPath'));
assert.equal(execSync('git diff --name-only main -- assets/consent.js', { cwd: root, encoding: 'utf8' }).trim(), '');

const status = execSync('git status --porcelain', { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
for (const line of status) {
  const file = line.slice(3);
  const ok = file === 'tests/outbound-click-tracking.test.js'
    || file === 'software-guides/assets/guides.css'
    || (file.endsWith('.html') && fs.readFileSync(path.join(root, file), 'utf8').includes('data-goatcounter'));
  assert.ok(ok, 'unexpected change: ' + line);
}

function loadPage(html, pageHref) {
  const counts = [];
  const listeners = [];
  const sandbox = {
    URL,
    decodeURIComponent,
    console,
    location: { href: pageHref },
    document: {
      addEventListener(type, fn, capture) { listeners.push({ type, fn, capture }); }
    }
  };
  sandbox.window = sandbox;
  sandbox.goatcounter = { count(opts) { counts.push(opts); } };
  vm.createContext(sandbox);
  let code = extractScriptContaining(html, 'function omClickPath');
  const etsyAt = html.indexOf('a[href*="etsy.com/listing"]');
  if (etsyAt >= 0) code += '\n' + extractScriptContaining(html, 'a[href*="etsy.com/listing"]');
  vm.runInContext(code, sandbox);
  function anchor(href, text, product) {
    const a = {
      href,
      hostname: '',
      textContent: text || '',
      getAttribute(name) {
        if (name === 'href') return href;
        if (name === 'data-product') return product || null;
        return null;
      },
      closest(sel) {
        if (sel === 'a[href]') return a;
        if (sel.indexOf('gumroad.com') >= 0 && href.indexOf('gumroad.com') >= 0) return a;
        if (sel.indexOf('etsy.com') >= 0 && href.indexOf('etsy.com') >= 0) return a;
        return null;
      }
    };
    try { a.hostname = new URL(href).hostname; } catch (err) {}
    return a;
  }
  return {
    counts,
    listeners,
    anchor,
    click(target) {
      for (const l of listeners) l.fn({ target });
    }
  };
}

const recordsHtml = fs.readFileSync(path.join(root, 'software-guides/pesticide-application-records-by-state.html'), 'utf8');
const records = loadPage(recordsHtml, recordsPage);
const outbound = records.listeners.filter((l) => String(l.fn).includes('omClickPath'));
assert.equal(outbound.length, 1);
assert.equal(outbound[0].type, 'click');
assert.equal(outbound[0].capture, true);

const dl = records.anchor('assets/pesticide-application-log.xlsx', 'Download the free Excel log (.xlsx)');
const child = { closest: (sel) => dl.closest(sel) };
records.click(child);
assert.deepEqual(records.counts, [{
  path: 'dl-pesticide-application-log.xlsx',
  title: 'Download the free Excel log (.xlsx)',
  event: true
}]);

records.counts.length = 0;
records.click(records.anchor('https://www.texasagriculture.gov/Regulatory-Programs/Pesticides/Structural-Pest-Control-Service/Structural-Pest-Control-Business/Structural-Business-Self-Auditing', 'TDA self-audit checklist'));
records.click(records.anchor('https://www.law.cornell.edu/regulations/texas/4-Tex-Admin-Code-SS-7-144', '4 TAC §7.144'));
records.click(records.anchor('#table', 'State table'));
assert.deepEqual(records.counts, []);

records.counts.length = 0;
const long = records.anchor('https://gorilladesk.com/pricing/', 'X'.repeat(80));
records.click(long);
assert.equal(records.counts.length, 1);
assert.equal(records.counts[0].path, 'out-gorilladesk.com');
assert.equal(records.counts[0].title.length, 60);
assert.equal(records.counts[0].event, true);

records.counts.length = 0;
records.click(records.anchor('https://pocomos.com/pricing', '   '));
assert.equal(records.counts[0].title, 'out-pocomos.com');

const missing = (() => {
  const counts = [];
  const listeners = [];
  const sandbox = {
    URL,
    decodeURIComponent,
    location: { href: recordsPage },
    document: { addEventListener(type, fn, capture) { listeners.push({ type, fn, capture }); } }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(extractScriptContaining(recordsHtml, 'function omClickPath'), sandbox);
  const a = records.anchor('https://gorilladesk.com/pricing/', 'pricing page');
  for (const l of listeners) l.fn({ target: a });
  return counts;
})();
assert.deepEqual(missing, []);

const truckFile = path.join(root, 'food-truck-menu-cost-calculator/index.html');
const truckHtml = fs.readFileSync(truckFile, 'utf8');
const truckCanon = truckHtml.match(/<link rel="canonical" href="([^"]+)"/)[1];
const truckHref = hrefsIn(truckHtml).find((h) => h.includes('gumroad.com/l/food-truck-menu-costing'));
assert.ok(truckHref, 'food truck gumroad link');
const truck = loadPage(truckHtml, truckCanon);
const slug = truckHref.match(/\/l\/([^\/?#]+)/)[1];
truck.click(truck.anchor(truckHref, 'Get the calculator', 'Food Truck Menu Cost Calculator'));
assert.equal(truck.counts.length, 1, 'gumroad click should fire exactly one GoatCounter event');
assert.equal(truck.counts[0].path, 'click-' + slug);
assert.equal(truck.counts[0].event, true);
assert.ok(!truck.counts.some((c) => String(c.path).startsWith('out-') || String(c.path).startsWith('dl-')));

const mileHtml = fs.readFileSync(path.join(root, 'mileage-log-spreadsheet/index.html'), 'utf8');
const mileCanon = mileHtml.match(/<link rel="canonical" href="([^"]+)"/)[1];
const mileHref = hrefsIn(mileHtml).find((h) => h.includes('etsy.com/listing'));
const mile = loadPage(mileHtml, mileCanon);
const etsyPath = mileHtml.match(/path:'(click-etsy-[^']+)'/)[1];
mile.click(mile.anchor(mileHref, 'Get it on Etsy'));
assert.equal(mile.counts.length, 1);
assert.equal(mile.counts[0].path, etsyPath);
assert.ok(!String(mile.counts[0].path).startsWith('out-'));

console.log('ok', tracked.length, 'pages;', trackedHosts.size, 'outbound hosts on the live links');
