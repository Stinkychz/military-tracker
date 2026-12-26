import { tables } from './wikitable.mjs';
const T = ["Colombian Navy", "List of ships of the Colombian Navy", "Ecuadorian Navy", "Myanmar Navy", "List of Myanmar Navy ships", "UMS Minye Theinkhathu", "Bangladesh Navy", "S26T submarine", "Type 039A submarine", "Azerbaijani Navy", "Heroine-class submarine", "Republic of Singapore Navy", "Royal Netherlands Navy", "Swedish Navy", "Blekinge-class submarine", "Ula-class submarine", "Romanian Naval Forces", "Royal Thai Navy", "Cuban Revolutionary Navy", "Venezuelan Navy", "Type 035 submarine", "Triton-class submarine", "List of equipment of the Royal Thai Navy", "Romeo-class submarine", "Sang-O-class submarine", "Yono-class submarine", "Sinpo-class submarine", "Royal Malaysian Navy", "Bolivarian Navy of Venezuela", "List of ships of the Royal Swedish Navy", "List of active Swedish Navy ships"];
for (let i = 0; i < T.length; i += 20) {
  let more = {};
  do {
    const r = await fetch('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', redirects: '1', format: 'json', formatversion: '2', titles: T.slice(i, i + 20).join('|'), ...more }), { headers: { 'User-Agent': 'open-source-military-tracker/1.0 (automated, open source; about once a day)' } });
    if (!r.ok) { console.log('HTTP', r.status, r.headers.get('retry-after')); break; }
    const j = await r.json();
    for (const p of j.query.pages) {
      if (!p.revisions) { if (p.missing) console.log('MISSING', p.title); continue; }
      console.log('\n##', p.title, p.revisions[0].timestamp.slice(0, 10));
      const tx = p.revisions[0].slots.main.content.replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '');
      for (const l of tx.split('\n').filter((l) => /submarine|\bactive\s*=|in service/i.test(l)).slice(0, 14)) console.log('   ~ ' + l.slice(0, 330));
      for (const t of tables(p.revisions[0].slots.main.content)) {
        const all = t.section + JSON.stringify(t.rows.map((x) => x.cells));
        if (!/submarin|submers|S[S-]?\d|class/i.test(all)) continue;
        const whole = /-class submarine|^Type|^UMS|^ORP|^Hero/.test(p.title) || /submarin/i.test(t.section);
        const rows = t.rows.filter((x) => whole || x.head || /submarin/i.test(x.cells.join()));
        if (!rows.some((x) => !x.head)) continue;
        console.log(' ==', t.section, t.rows.length);
        for (const x of rows.slice(0, 45)) console.log('  ' + (x.head ? '!' : ' ') + x.cells.slice(0, 10).map((c) => c.slice(0, 40)).join('|'));
      }
    }
    more = j.continue;
  } while (more);
}
