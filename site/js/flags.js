// Every country's flag, from flag-icons (MIT, vendor/flags-LICENSE.txt), in one picture: 16 across, 60 by 45 pixels each, in the order below.
const CODES = 'ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br bs bt bv bw by bz ca cc cd cf cg ch ci ck cl cm cn co cp cr cu cv cw cx cy cz de dg dj dk dm do dz ec ee eg eh er es et eu fi fj fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu ic id ie il im in io iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pc pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug um un us uy uz va vc ve vg vi vn vu wf ws xk xx ye yt za zm zw'.split(' '), W = 60, H = 45, ACROSS = 16;
let sheet = null, asked = null;
/** Loads the picture once. Until then, and for places without a flag, nothing is drawn. */
export const loadFlags = () => asked ??= new Promise(done => { const i = new Image(); i.onload = () => { sheet = i; done(true); }; i.onerror = () => { asked = null; done(false); }; i.src = 'vendor/flags.webp'; });
export const hasFlag = code => CODES.includes(String(code || '').toLowerCase());
/** Draws a flag on a canvas, its middle at x, y, with a dark edge. Round for small marks, square for bigger ones. Says whether it could. */
export function drawFlag(g, code, x, y, w, {round = false, edge = '#05080d'} = {}) {
  const i = CODES.indexOf(String(code || '').toLowerCase()); if (i < 0 || !sheet) return false; const h = round ? w : w * 0.72;
  g.save(); g.beginPath(); round ? g.arc(x, y, w / 2, 0, 7) : g.roundRect(x - w / 2, y - h / 2, w, h, w * 0.09); g.strokeStyle = edge; g.lineWidth = 3; g.stroke(); g.clip();
  const part = round ? [(W - H) / 2, H] : [0, W]; g.drawImage(sheet, i % ACROSS * W + part[0], Math.floor(i / ACROSS) * H, part[1], H, x - w / 2, y - h / 2, w, h); g.restore(); return true;
}
/** The same flag as a small element for lists and pages. */
export function flagBadge(code, size = 20) {
  const c = document.createElement('canvas'), k = Math.min(3, devicePixelRatio || 1); c.width = c.height = (size + 4) * k; c.style.cssText = `width:${size + 4}px;height:${size + 4}px;flex:none`; c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d'); g.scale(k, k); loadFlags().then(() => drawFlag(g, code, size / 2 + 2, size / 2 + 2, size, {round: true})); return c;
}
/** The flag as plain markup, cut out of the same picture by the stylesheet. `--at` moves with the size, in percent. */
export function flagPlace(code) { const i = CODES.indexOf(String(code || '').toLowerCase()); return i < 0 ? null : `${(i % ACROSS * W + (W - H) / 2) / (ACROSS * W - H) * 100}% ${Math.floor(i / ACROSS) / (Math.ceil(CODES.length / ACROSS) - 1) * 100}%`; }
