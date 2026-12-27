// On-the-ground reports from Bluesky's public stream. No account, key or package needed.
// Runs unchanged in a browser page and in Node 22 (recorder/social/collect.mjs).
// Everything this produces is UNVERIFIED: place names come from the words in a post, never from GPS.

const HOUR = 3600e3;
export const STREAMS = ['jetstream.us-east.bsky.network', 'jetstream.us-west.bsky.network'];
export const FAMILY = { strike: 'attack', explosion: 'attack', 'air-defence': 'attack', siren: 'attack', aircraft: 'aircraft', ship: 'ship', troops: 'troops', other: 'other' };

// ---------- text ----------
const unify = s => s.replace(/[إأآ]/g, 'ا').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ى/g, 'ی').replace(/ة/g, 'ه');
export function key(s) {
  s = s.toLowerCase().replace(/’/g, "'").replace(/\u200c/g, ' ').normalize('NFD').replace(/(?![\u0306\u0308])\p{Mn}/gu, '').normalize('NFC');
  return unify(s).replace(/[\s\-־'.]+/g, ' ').trim();
}
const clean = t => t.normalize('NFKC').replace(/https?:\/\/\S+|\b[\w-]+(\.[\w-]+)+\/\S*/g, ' ').replace(/[\u200b\u200e\u200f\u2066-\u2069]/g, '');

// ---------- what happened ----------
// Order matters: the first match names the report.
const EVENTS = [
  ['aircraft', /(fighter )?jets?( have)? (scrambl\w+|intercept\w*)( \S+){0,4} (aircraft|plane|jet|bomber)s?\b/iu],
  ['siren', /air[- ]?raid (siren|alert|alarm|warning)s?|sirens? (are |is )?(sounding|sound|blaring|going off|wailing)|missile alert|повітрян\S* тривог|тривога|воздушн\S* тревог|ракетн\S* опасност|צבע אדום|אזעק(ה|ות)|صفارات ال?[اإ]نذار|آژیر|alarma antia[eé]rea/iu],
  ['air-defence', /air[- ]?defen[cs]e\S*( \S+){0,4} (active|activated|activity|working|firing|engag\w+|operating|responding|respond\w*|intercept\w*|countering|repelling|in action)|air[- ]?defen[cs]es? (is|are|was|were) \w+ing|(missile|drone|rocket)s?( \S+){0,3} (intercepted|shot down|downed)|(intercept(ed|ing)|shot down|shooting down|downed)( \S+){0,4} (missile|drone|uav|jet|aircraft|helicopter|shahed)s?|interceptions? (over|heard|seen|in)|(працю\S+|чути|робот\S+) ппо|ппо (працю|чути)|(работа\S*|слышн\S*) пво|пво (работа|отраб)|پدافند\S*( \S+){0,3} (فعال|شلیک|درگیر)|الدفاعات الجوی\S*|الدفاعات الجوي\S*|اعتراض (صاروخ|صواریخ|صواريخ|مسی|مسي|طائر)|יירוט/iu],
  ['strike', /(air ?strike|missile strike|drone strike|rocket fire|shelling|bombardment)s?\b|(missile|rocket|drone|shahed|uav|bomb)s?( \S+){0,3} (hit|struck|strike|strikes|slammed|landed|attack(ed|ing)?|target(ed|ing)?|over|overhead|incoming|flying|inbound)\b|(ballistic|cruise) missiles?|under (missile |drone |ballistic |air )?attack|приліт|прильот|влучан|шахед|обстріл|прил[её]т|удар(ил)?\S* (по|бпла|дрон|ракет)|атак\S*( \S+){0,2} (дрон|бпла|беспилот|безпілот)|(дрон|бпла|беспилот|безпілот)\S*( \S+){0,2} атак|обстрел|غار[ةه]|غارات|قصف|حمله (هوایی|پهپادی|موشکی)|موشک\S* .{0,20}(اصابت|شلیک)|ataque (a[eé]reo|con drones|con misiles)|bombardeo/iu],
  ['explosion', /(explosions?|blasts?|booms?|detonations?)( \S+){0,6} (heard|reported|rock\w*|shak\w+|shook|seen|felt|right now|just now)|(heard|hear|hearing|felt|saw|loud|huge|massive|several|multiple|big|powerful|strong|series of|two|three|five)( \S+){0,4} (explosions?|blasts?|booms?)\b|explosions? (in|near|at|over|across)|вибух|взрыв|انفجار|پکیدن|דף? פיצו(ץ|צים)|פיצו(ץ|צים)|(fuerte|se escuch\S+|varias?|reportan?)( \S+){0,4} explosi[oó]n(es)?/iu],
  ['aircraft', /(fighter jet|warplane|military (plane|aircraft|helicopter|jet)|bomber|refuell?ing tanker|tanker (aircraft|plane)|kc-?(135|46)|b-?(52|2|1b)|f-?(15|16|18|22|35)|c-?17|black ?hawk|chinook|apache|awacs|mq-?9|reaper drone)s?( \S+){0,8} (over|overhead|flying|flew|fly|circling|landed|landing|taking off|took off|seen|spotted|passing|low|arriv\w+|scrambled|heading)\b|(літа\S+|винищувач\S*|истребител\S*|вертол[её]т\S*)( \S+){0,4} (над|летить|летит|злет|взлет)|جنگنده|طائرات حربی|طائرات حربي|طيران حربي|تحلیق|تحليق|aviones? (militar|de combate|cisterna)\S*|cazas? (militar|f-)\S*/iu],
  ['ship', /(?<![\p{L}])(warship|destroyer|aircraft carrier|frigate|submarine|cruiser|amphibious (assault )?ship|uss [a-z]+|navy (ship|vessel)|naval vessel|coast guard cutter)s?( \S+){0,10} (off|near|spotted|seen|sighted|arriv\w+|depart\w+|leaving|left|entering|entered|passing|anchored|docked|heading|approaching|sail\w+)\b|(spotted|seen|filmed)( \S+){0,3} (warship|destroyer|carrier|submarine|frigate)|buque de guerra|destructor (de|ee|estad)|ناو (جنگی|هواپیمابر)|بارج[ةه]|військов\S+ корабл|военн\S+ корабл/iu],
  ['troops', /(military|army|armou?red|troop|tank)s? (convoy|column|movement)s?|(military|troop|naval)s? build-?up( \S+){0,2} (in|at|near|around|along|on|off)\b|convoy of( \S+){0,3} (tank|military|army|armou?red|humvee|vehicle)s?|(troops|tanks|soldiers|marines)( \S+){0,4} (moving|arriving|entering|deployed|deploying|crossing|seen|spotted)\b|(колон[аи]|колонна) (техн|військ|воен)|convoy militar|رتل عسکری|رتل عسكري/iu],
];
const STRONG = /air ?strike|missile|rocket fire|drone|uav|shahed|air[- ]?(raid|defen)|warship|destroyer|fighter jet|military|army|navy|f-?(15|16|18|22|35)\b|ballistic|shell(ing|ed)|kc-?(135|46)|b-?(52|2)\b|ракет|дрон|бпла|шахед|пво|ппо|صاروخ|صواریخ|موشک|پهپاد|مسی|غار|قصف|misil|militar|טיל|אזעק/iu;
// Same words, different subject.
const NOT_MILITARY = /انفجار (ال)?مرفأ|انفجار بندر بیروت|(beirut )?port (blast|explosion) (case|probe|indict\w*|investigation|trial)|propane|gas (leak|line|main|explosion)|boiler|firework|volcan|video ?game|gameplay|playtest|\bgam(e|er|ing)\b|movie|film review|episode|album|playlist|now ?playing|blues explosion|\bband\b|concert|lyric|novel|fanfic|anime|minecraft|population explosion|explosion of (colou?r|flavou?r|joy|interest)|recipe|meteor|asteroid|spacex|starship|super bowl|football|touchdown|trending|top \d+|horoscope|#?history\b|museum|airshow|air show|flypast|flyover|انفجار (سکانی|سكاني|جمعیت|قیمت|غضب|خشم)|انفجار المنطق|газов|салют|феєрверк|фейерверк|test of (the )?siren|siren test|anti-drone net|bust of|unveil(s|ed)|landmark honou?ring|انفجار الوضع|انفجار الأوضاع/iu;
// Talk about what might happen, or opinion, is not a sighting.
const HYPOTHETICAL = /\b(if (the|we|they|trump|he|russia|iran|china|israel|cuba)|what if|would (have|be|make)|could (strike|attack|hit|make|be)|may (strike|attack)|might|prospect of|should (we|they|have)|imagine|threat(en)?s? (to|of|that)|plans? to|weigh(s|ing)|considering|decide (on|whether)|warns? (of|that|against)|vows?|preparing to|opinion|analysis|explain(s|er|ed)|think we|do they|just wait|entirely possible|how stupid|not be surprised|wouldn't be surprised|nobody would|becom\w+ the target|has urged|have urged|consider intercepting|would receive|(is|are|was|were) (preparing|stockpiling)|come to terms with|growing warnings|allegations of|solidarity|condemn\w*|summon(s|ed)|has a range|range of)\b|amenazando|desembarcado ya|якби|если бы|لو أن/iu;
// These rule a post out even when it also says that something was seen.
const NOT_REAL = /\b((crisis|war|2\d{3}) scenario|scenario for|constructs a|hypothetical|theoretical\w*|i'd expect|irresponsible)\b/iu;
const PAST_DATE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?,? (20\d\d)\b/iu;
const FIRSTHAND = /\b(i|we)( (just|can|could|also|still|literally|keep|am|are|'?ve)){0,3} (heard|hear|hearing|saw|see|seeing|felt|feel)\b|\b(woke (me|us)|over (my|our)|outside my|near me|from my|my (window|windows|house|apartment|building|street|neighbou?rhood|city|town|area|roof|balcony|kids|cat|dog)|our (area|city|town|street|building|house))\b|^\W*(just )?heard\b|у нас|у мене|над нами|(^|[^\p{L}])(я|ми|мы) (чу|слыш|бач|виж)\S*|чую|слышу|чути|מעלינו|אצלנו|سمعت|سمعنا|عندنا|فوقنا|شنیدم|شنیدیم|(yo |acabo de |se )(escuch|o[ií])\S*|mi (casa|ventana|barrio)/iu;
const RELAY = /t\.me\/|telegram|according to|reports? (say|indicate|that)|reported(ly)?\b|sources?\s*:|\bvia\b|breaking|update:|correspondent|journalists?|media|news|eyewitness|witnesses|\bRT\b|ministry|armed forces|general staff|osint|footage|mayor|governor|повідомля|сообща|пишуть|пишут|мер |мэр|وفق|أفاد|گزارش|خبر/iu;

// Sirens and troop moves that are practice. Shown, but said to be a drill.
const DRILL = /\b(drills?|exercises?|practi[cs](e|es|ed|ing)|rehears\w+|simulat\w+)\b|навчан|учени[яей]|simulacro|مناور|تدریب/iu;

// ---------- how old ----------
const OLD_WORDS = /\b(throwback|tbt|on this day|years? ago|months? ago|weeks? ago|last (year|month|week)|anniversary|archiv(e|al)|old (video|footage|clip|photo)|file (photo|footage)|remember when|back in (19|20)\d\d|re-?upload(ed)?|from (19|20)\d\d)\b|рок(и|ів) тому|річниц|лет назад|годовщин|архів|архив|קבל|قبل (سنة|عام|أعوام|سنوات)|سال پیش|أرشيف|hace (un |\d+ )?a[nñ]os?|aniversario/iu;
const MONTH = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function looksOld(text, links, now) {
  if (OLD_WORDS.test(text)) return true;
  const y = new Date(now).getUTCFullYear();
  const old = (yy, mm, dd) => now - Date.UTC(yy, mm, dd) > 84 * HOUR;
  let older = false, recent = false; // a post that also names a date from the last days is about now
  for (const m of text.matchAll(/\b(19[4-9]\d|20[0-4]\d)\b(?!\s?(hrs|hours|km|kg|gmt|utc|local|est|lbs|ft|people|troops|drones|missiles))/gi))
    if (+m[1] < y && !/[:.,]$/.test(text.slice(0, m.index))) return true;
  for (const m of text.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b|\b(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi)) {
    const mm = MONTH.indexOf((m[1] || m[4]).toLowerCase()), dd = +(m[2] || m[3]);
    if (dd < 1 || dd > 31) continue;
    const yy = Date.UTC(y, mm, dd) - now > 48 * HOUR ? y - 1 : y;
    if (old(yy, mm, dd)) older = true; else recent = true;
  }
  if (older && !recent) return true;
  for (const u of links) {
    const m = /\/(20\d\d)[/-](\d{1,2})(?:[/-](\d{1,2}))?(?=[/-]|$)/.exec(u);
    if (m && old(+m[1], +m[2] - 1, m[3] ? +m[3] : 28)) return true;
  }
  return false;
}

// ---------- where ----------
// Places GeoNames cities lack: seas, regions, small states, bases. [name, country, lat, lon, radiusKm, names]
const EXTRA = [
  ['Gaza Strip', 'PS', 31.42, 34.36, 25, 'gaza strip|غزه|قطاع غزه|רצועת עזה|עזה|сектор газа'], ['West Bank', 'PS', 32.0, 35.25, 60, 'west bank|الضفه الغربیه'],
  ['Doha al-Hoss, Aramoun', 'LB', 33.766, 35.477, 5, 'doha el hoss|doha al hoss|doha al hus|doha al hass|doha al hos|doha al hassan area|dawhat al hoss|dawhat al hass|dohat al hoss|aramoun|دوحه الحص|عرمون'], ['Kuwait', 'KW', 29.3, 47.8, 80, 'kuwait|الکویت|کویت|кувейт'], ['Bahrain', 'BH', 26.07, 50.55, 25, 'bahrain|البحرین|بحرین'], ['Qatar', 'QA', 25.3, 51.2, 80, 'qatar|قطر'],
  ['Crimea', 'UA', 45.3, 34.4, 130, 'crimea|крим|крым|криму|крыму'], ['Kerch Bridge', 'UA', 45.31, 36.51, 10, 'kerch bridge|crimean bridge|керченський міст|кримський міст|крымский мост'],
  ['Southern Lebanon', 'LB', 33.3, 35.4, 40, 'south lebanon|southern lebanon|جنوب لبنان|الجنوب اللبنانی'], ['Tyre', 'LB', 33.27, 35.2, 10, 'tyre'], ['Dahiyeh, Beirut', 'LB', 33.85, 35.51, 5, 'dahiyeh|dahieh|الضاحیه'],
  ['Strait of Hormuz', 'XZ', 26.55, 56.4, 90, 'strait of hormuz|hormuz|مضیق هرمز|تنگه هرمز|هرمز'], ['Red Sea', 'XZ', 20.0, 38.5, 600, 'red sea|البحر الاحمر|دریای سرخ'], ['Bab el-Mandeb', 'XZ', 12.6, 43.3, 60, 'bab el mandeb|bab al mandab|باب المندب'],
  ['Black Sea', 'XZ', 43.4, 34.0, 400, 'black sea|чорне море|чорному морі|черное море|черном море'], ['Baltic Sea', 'XZ', 57.5, 19.5, 400, 'baltic sea|балтийск море'], ['Taiwan Strait', 'XZ', 24.5, 119.5, 150, 'taiwan strait|台灣海峽|台湾海峡'],
  ['South China Sea', 'XZ', 13.0, 114.0, 700, 'south china sea|west philippine sea'], ['Persian Gulf', 'XZ', 27.0, 51.0, 300, 'persian gulf|arabian gulf|خلیج فارس'], ['Florida Straits', 'XZ', 24.0, -81.5, 150, 'florida straits|straits of florida|estrecho de florida'],
  ['Guantánamo Bay', 'CU', 19.9, -75.15, 15, 'guantanamo bay|gitmo|guantanamo naval base'], ['Florida', 'US', 28.2, -82.0, 300, 'florida'], ['Key West', 'US', 24.56, -81.78, 10, 'key west'], ['MacDill AFB, Tampa', 'US', 27.85, -82.52, 10, 'macdill'], ['Homestead ARB', 'US', 25.49, -80.38, 10, 'homestead air reserve base|homestead arb'],
  ['Tyndall AFB', 'US', 30.07, -85.58, 10, 'tyndall'], ['Eglin AFB', 'US', 30.48, -86.53, 15, 'eglin'], ['Naval Station Mayport', 'US', 30.39, -81.4, 10, 'mayport'], ['Naval Station Norfolk', 'US', 36.95, -76.31, 10, 'naval station norfolk'],
  ['RAF Fairford', 'GB', 51.68, -1.79, 10, 'fairford'], ['RAF Mildenhall', 'GB', 52.36, 0.49, 10, 'mildenhall'], ['RAF Lakenheath', 'GB', 52.41, 0.56, 10, 'lakenheath'], ['Ramstein Air Base', 'DE', 49.44, 7.6, 10, 'ramstein'],
  ['Al Udeid Air Base', 'QA', 25.12, 51.31, 10, 'al udeid|udeid|العدید'], ['Diego Garcia', 'IO', -7.31, 72.41, 20, 'diego garcia'], ['Kharg Island', 'IR', 29.24, 50.31, 10, 'kharg|جزیره خارک'], ['Natanz', 'IR', 33.72, 51.73, 10, 'natanz|نطنز'], ['Fordow', 'IR', 34.88, 50.99, 10, 'fordow|فردو'],
  ['Engels air base', 'RU', 51.48, 46.21, 10, 'engels air base|энгельс'], ['Karachev', 'RU', 53.12, 34.98, 8, 'karachev|карачев'], ['Khanskaya air base', 'RU', 44.68, 40.04, 8, 'khanskaya|khanska|ханская|ханской|ханскую'], ['Hrubieszów', 'PL', 50.81, 23.89, 10, 'hrubieszow|hrubieszów|грубешів|грубешув'],
  ['Belgorod', 'RU', 50.6, 36.59, 12, 'бнр|belgorod'], ['Jurf al-Sakhar', 'IQ', 32.86, 44.2, 15, 'jurf al sakhar|جرف الصخر'],
];
// Countries only steer the choice between same-named towns, and place ships "off" a coast.
const COUNTRIES = { UA: 'ukraine|ukrainian|україн\\S*|украин\\S*|اوکرانیا|اوکراین', RU: 'russia|росі\\S*|росси\\S*|روسیا|روسیه', IR: 'iran|iranian|іран\\S*|иран\\S*|ایران|אירן', IQ: 'iraq|iraqi|العراق|عراق', IL: 'israel|israeli|ізраїл\\S*|израил\\S*|اسرائیل|ישראל', LB: 'lebanon|lebanese|لبنان|לבנון', SY: 'syria|syrian|سوریا|سوریه', YE: 'yemen|yemeni|الیمن|یمن|іемен', SA: 'saudi|السعودیه|عربستان', CU: 'cuba|cuban|куб[аыеі]', VE: 'venezuela|venezuelan', TW: 'taiwan|taiwanese', SD: 'sudan|sudanese|السودان', PL: 'poland|polish|польщ\\S*|польш\\S*', TR: 'turkey|turkiye|turkish', PK: 'pakistan|pakistani', AF: 'afghanistan|afghan', IN: 'india|indian', CN: 'china|chinese', US: 'usa|united states|florida|texas|california', AE: 'uae|emirates|الامارات', LY: 'libya|libyan|لیبیا', JO: 'jordan|jordanian|الاردن', RO: 'romania|romanian', FI: 'finland|finnish' };
const COAST = { CU: ['Off Cuba', 23.4, -82.0, 300], VE: ['Off Venezuela', 11.5, -66.5, 350], TW: ['Off Taiwan', 23.8, 122.3, 250], YE: ['Off Yemen', 13.5, 45.5, 350], IR: ['Off Iran', 26.3, 55.0, 300], LB: ['Off Lebanon', 33.9, 35.0, 80], SY: ['Off Syria', 35.2, 35.4, 80] };
const COUNTRY_RE = Object.fromEntries(Object.entries(COUNTRIES).map(([c, r]) => [c, new RegExp(`(^|[^\\p{L}])(${r})(?![\\p{L}])`, 'iu')]));
// Places where a plain "explosion" is likely to be war-related. Elsewhere the post must name something military.
const WAR = new Set('UA RU IR IQ IL PS LB SY YE KW BH QA SA AE SD SS LY ML MM CU VE AF XZ'.split(' '));
const REGION = /^[\s,]*(region|oblast|krai|kray|край|кра[йяюе]|voivodeship|county|province|governorate|district|област\S*|район\S*|محافظه|استان)/iu;
const PLACE_PREP = /(^|[^\p{L}])(in|near|at|over|on|off|outside|towards?|across|around|rocks?|hits?|strikes?|struck|attack(s|ed|ing)?|targets?|targeted|targeting|inbound to|bound for|heading to|headed to|landed|moved to|у|в|во|над|під|под|по|біля|возле|на|في|فی|علی|على|در|به|en|cerca de|sobre|ב)\s*[#"“]?\s*(the )?(\p{L}+['’]s )?((northern|southern|eastern|western|central|downtown|city of|مدینه|شهر|місті|городе) )?$/iu;

// Capitals that mostly appear as a government ("Moscow is stockpiling"). They count as a place only when the words put the event there.
const ACTOR = /^(moscow|washington|brussels|warsaw|havana|tehran|beijing|london|paris|berlin|ankara|athens|helsinki|seoul|tokyo|taipei|caracas|jerusalem|москва|вашингтон|брюссель|варшава|гавана|тегеран|київ та москва|la habana|moscu|واشنطن|موسکو|موسكو|تهران|طهران|مسکو)$/;
const IS_THERE = /^['’]?s?\s*(-|,)?\s*(\S+ )?(region|oblast|area|suburbs?|airport|sky|skies|refinery|metro|under attack|is under|was hit|hit by|attacked|област\S*|област|airspace)/iu;
// Town names that are usually something else: "the city", "port", a river and missile system called Desna.
const STOP = /^(oklahoma|مدینه|المدینه|شهر|القدیمه|الجدید|الجدیده|مرفا|desna|десна)$/;

export class Gazetteer {
  constructor(json) {
    this.map = new Map();
    for (const [name, cc, lat, lon, r, names] of EXTRA) for (const n of names.split('|')) this.#add(key(n), { name, cc, lat, lon, r, pop: 1e7 });
    for (const [name, cc, lat, lon, pop, names] of json.places) {
      const p = { name, cc, lat, lon, pop, r: pop > 2e6 ? 25 : pop > 5e5 ? 15 : pop > 1e5 ? 10 : 6 };
      for (const n of names.split('|')) this.#add(n, p);
    }
    this.stems = new Map(); // Ukrainian and Russian change the ending of a name: Харків, у Харкові, над Харковом
    for (const [k, v] of this.map) if (/^[\u0400-\u04ff ]{4,}$/.test(k)) for (const s of cyrStems(k, 1)) { const cur = this.stems.get(s); if (!cur || v[0].pop > cur[0].pop) this.stems.set(s, v); }
  }
  #add(k, p) { const a = this.map.get(k); if (a) { if (!a.some(q => km(q, p) < 30)) a.push(p); } else this.map.set(k, [p]); }
  #lookup(k) {
    if (STOP.test(k)) return;
    let v = this.map.get(k); if (v) return v;
    if (/^[\u0400-\u04ff ]+$/.test(k)) { for (const s of cyrStems(k, 3)) if ((v = this.stems.get(s))) return v; return; }
    if (/^[\u0600-\u06ff]/.test(k)) { const m = /^(و|ب|ل|ف|وب)(.{4,})$/.exec(k); return m && !STOP.test(m[2]) ? this.map.get(m[2]) : undefined; }
    if (/^[\u05d0-\u05ea]/.test(k) && k.length > 4) return this.map.get(k.replace(/^[ובלהמ]/, ''));
  }
  find(text) {
    const words = [...text.matchAll(/[\p{L}\p{M}'’\u200c]+/gu)], hits = [];
    for (let i = 0; i < words.length; i++) for (let n = Math.min(4, words.length - i); n > 0; n--) {
      const a = words[i].index, z = words[i + n - 1].index + words[i + n - 1][0].length, raw = text.slice(a, z);
      if (raw.length < 3 || /[\n.,;:!?()|]/.test(raw)) continue;
      const c = raw[0]; if (c.toLowerCase() !== c.toUpperCase() && c !== c.toUpperCase() && text[a - 1] !== '#') continue;
      const v = this.#lookup(key(raw)) || (text[a - 1] === '#' && this.#lookup(key(raw.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'))));
      if (v) { hits.push({ a, z, raw, options: v }); i += n - 1; break; }
    }
    return hits;
  }
  // Returns {place fields, ambiguous} or null.
  locate(text, eventAt, type) {
    const cc = Object.keys(COUNTRY_RE).filter(c => COUNTRY_RE[c].test(unify(text)));
    if (type === 'ship') for (const c of cc) if (COAST[c] && new RegExp(`(?<![\\p{L}])(off|near|around|toward|towards|frente a|cerca de|costas? de)\\s+(\\S+ ){0,3}(${COUNTRIES[c]})(?![\\p{L}])`, 'iu').test(text) && !this.find(text).some(h => h.options.some(o => o.cc === c && o.r <= 60)))
      return { place: COAST[c][0], country: c, cc: c, lat: COAST[c][1], lon: COAST[c][2], radiusKm: COAST[c][3], ambiguous: false };
    const scored = this.find(text).map(h => {
      const inCountry = h.options.filter(o => cc.includes(o.cc)), pool = (inCountry.length ? inCountry : h.options).slice().sort((x, y) => (WAR.has(y.cc) - WAR.has(x.cc)) * 3 + ((key(y.name) === key(h.raw)) - (key(x.name) === key(h.raw))) * 1.5 + Math.log10(y.pop / x.pop));
      const p = pool[0], unclear = !inCountry.length && p.cc !== 'XZ' && (cc.length > 0 || (pool.length > 1 && !WAR.has(p.cc)));
      let s = 0;
      const before = text.slice(Math.max(0, h.a - 40), h.a), after = text.slice(h.z, h.z + 40), there = PLACE_PREP.test(before);
      if (there) s += 3;
      if (h.a >= eventAt && h.a - eventAt < 45) s += 1; // "air strike near Beirut, as protests in Tel Aviv..."
      if (ACTOR.test(key(h.raw)) && !there && !IS_THERE.test(after)) s -= 5;
      // A ship, a person, a news source or a launch site with a town's name.
      if (/(USS|HMS|INS|USNS|USCGC)\s+$/.test(before) || /^\s+(osint|post|times|news|tribune|journal|chronicle|gazette)\b/i.test(after)) s -= 9;
      if (/^\s+(district|street|avenue) (of|in)\b/i.test(after)) s -= 6; // the Kyiv district of Kharkiv
      if (/^vladimir$|^volodymyr$|^володимир$|^владимир$/.test(key(h.raw)) && /^\s+\p{Lu}/u.test(after)) s -= 9;
      if (/(launched|fired|запущен\S*|пуск\S*)( \S+)? (from|з|із|из|с)( the)?( \S+ and)?\s+$/iu.test(before)) s -= 6;
      if (inCountry.length) s += 1; else if (cc.length && p.cc !== 'XZ' && !there) s -= 1;
      if (text[h.a - 1] === '#') s -= 0.5;
      if (/^['’]s\b|^\s+(says?|said|warns?|claims?|accus\w+|denounc\w+|vow\w*|announc\w+|correspondent)/i.test(text.slice(h.z, h.z + 20))) s -= p.r > 60 ? 0 : 3; // "Kuwait says its defences..." is about Kuwait; "Moscow says" often is not about Moscow
      if (/(from|president|minister of|based in|correspondent in|من|з|із|из)\s+$/iu.test(text.slice(Math.max(0, h.a - 20), h.a))) s -= 2;
      const wide = REGION.test(text.slice(h.z));
      if (p.r > 60 || wide) s -= 1; // prefer a town to the region round it
      s -= Math.min(2, Math.abs(h.a - eventAt) / 120);
      const r = wide ? Math.max(p.r, /^[\s,]*(kra[iy]|кра)/iu.test(text.slice(h.z)) ? 150 : /^[\s,]*voiv/i.test(text.slice(h.z)) ? 120 : 80) : p.r;
      return { s, unclear, p: { place: p.name, country: p.cc === 'XZ' ? '' : p.cc, cc: p.cc, lat: p.lat, lon: p.lon, radiusKm: r } };
    }).filter(h => h.s > -2).sort((a, b) => b.s - a.s);
    if (!scored.length) {
      const c = type === 'ship' && cc.length === 1 && COAST[cc[0]];
      return c ? { place: c[0], country: cc[0], cc: cc[0], lat: c[1], lon: c[2], radiusKm: c[3], ambiguous: false } : null;
    }
    // A ship is not on land: with only a wide region to go by, use the coast the post is about.
    const coast = type === 'ship' && scored[0].p.radiusKm > 60 && scored[0].p.cc !== 'XZ' && cc.find(c => COAST[c]);
    if (coast) return { place: COAST[coast][0], country: coast, cc: coast, lat: COAST[coast][1], lon: COAST[coast][2], radiusKm: COAST[coast][3], ambiguous: false };
    const [x, y] = scored;
    const rival = y && x.s - y.s < 0.5 && km(x.p, y.p) > 60;
    return { ...x.p, ambiguous: x.unclear || !!rival };
  }
}
// Only real case endings come off, so that Дмитро is not Дмитров and украинские is not Українськ.
const ENDING = /^(а|я|у|ю|е|є|і|ї|и|ы|о|ь|й|ою|ею|ой|ей|ом|ем|єм|ам|ям|ах|ях|ами|ями|ові|еві)$/;
const NAME_ENDING = /^[аеиіоуяюьйїєы]$/;
function cyrStems(k, max) {
  const out = [k], words = k.split(' '), last = words.pop(), ok = max === 1 ? NAME_ENDING : ENDING;
  for (let n = 1; n <= max && last.length - n >= 4; n++) if (ok.test(last.slice(-n))) out.push([...words, last.slice(0, -n)].join(' '));
  // Харків/Харкові, Київ/Києві, Львів/Львові: і or ї before the last consonant becomes о or є. Кременчук/Кременчуці: к becomes ц.
  return out.flatMap(s => { const t = s.replace(/ц$/, 'к').replace(/[іо](?=[^аеиіоуяюєї]$)/, '*').replace(/[їє](?=[^аеиіоуяюєї]$)/, '%'); return t === s ? [s] : [s, t]; });
}
export function km(a, b) {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lon - a.lon) * r / 2);
  return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y));
}

// ---------- one post ----------
// X charges for reading posts, but a post somebody links to can be shown with X's own free embed.
export const xLink = s => { const m = /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w{1,15})\/status\/(\d{10,20})/.exec(s); return m ? `https://x.com/${m[1]}/status/${m[2]}` : ''; };
export const xTime = url => Number((BigInt(url.split('/').pop()) >> 22n) + 1288834974657n); // X post ids contain the time
function media(e) {
  if (!e) return []; e = e.media || e;
  return [...(e.images || []).map(i => i.image), e.video].map(b => b?.ref?.$link || (typeof b?.ref === 'string' ? b.ref : '') || b?.cid).filter(Boolean);
}
/** post: {uri, did, record, time(ms, when the network saw it)} -> report, or null with the reason in `why`. */
export function classify(post, gaz, why = {}) {
  // post.submitted: a person sent this link in on purpose, so only the place has to be readable.
  const sub = !!post.submitted, no = r => { why.reason = r; return null; };
  const rec = post.record; if (!rec?.text) return no('empty');
  if ((rec.labels?.values || []).some(l => /porn|sexual|nudity|no-unauthenticated/.test(l.val))) return no('label');
  const text = clean(rec.text); if (text.length < 12 && !sub) return no('short');
  let type, at;
  for (const [t, re] of EVENTS) { const m = re.exec(text); if (m) { type = t; at = m.index; break; } }
  if (!type && sub) { type = 'other'; at = 0; }
  if (!type) return no('no-event');
  if (!sub && NOT_MILITARY.test(text)) return no('not-military');
  if (!sub && /sitrep|daily (brief|summary|digest)|round-?up|front page|\d violations|\d,\d{3} times|portada de hoy|(^|\s)1[.)] .*\s2[.)] /isu.test(text)) return no('digest'); // several events in one post cannot be one place
  const past = PAST_DATE.exec(text);
  if (!sub && (NOT_REAL.test(text) || (past && +past[2] < new Date(post.time).getUTCFullYear() - (new Date(post.time).getUTCMonth() ? 0 : 1)))) return no('not-now');
  const first = FIRSTHAND.test(text);
  if (!sub && HYPOTHETICAL.test(text) && !/\b(spotted|seen|filmed|sighted|heard)\b/i.test(text)) return no('hypothetical');
  if (!sub && rec.reply && !first) return no('reply');
  if (!sub && /\?\s*$/.test(text) && !first) return no('question');
  const loc = (post.placeHint && gaz.locate(post.placeHint, 0, type)) || gaz.locate(text, at, type); if (!loc) return no('no-place');
  if (!sub && !WAR.has(loc.cc) && !STRONG.test(text)) return no('civil');
  // Some posts give coordinates. Trust them when they agree with the place named.
  const far = /(\d+(?:\.\d+)?)\s*(nautical miles|nmi?|miles|mi|km|kilomet\w+)\s+(?:\w+\s+)?(?:off|of|from|away)\b/i.exec(text);
  if (far) loc.radiusKm = Math.min(400, Math.max(loc.radiusKm, Math.round(far[1] * (/^n/i.test(far[2]) ? 1.85 : /^mi/i.test(far[2]) ? 1.6 : 1)))); // "66 miles off X" is somewhere within 66 miles of X
  const c = /(-?\d{1,2}\.\d{3,})\s*°?\s*[NS]?[,;\s]+\s*(-?\d{1,3}\.\d{3,})/.exec(text), at2 = c && { lat: +c[1], lon: +c[2] };
  if (at2 && Math.abs(at2.lat) <= 90 && Math.abs(at2.lon) <= 180 && km(at2, loc) < Math.max(150, loc.radiusKm * 2)) Object.assign(loc, at2, { radiusKm: 2, ambiguous: false });
  else if (type === 'ship') loc.radiusKm = Math.max(loc.radiusKm, 40); // "off" a town, not in it
  const created = Date.parse(rec.createdAt) || post.time;
  if (!sub && post.time - created > 6 * HOUR) return no('late-import'); // written long before the network saw it
  const ext = rec.embed?.external?.uri || rec.embed?.media?.external?.uri || '';
  const links = [ext, ...(rec.facets || []).flatMap(f => f.features || []).map(f => f.uri)].filter(Boolean);
  if ([...text.matchAll(/\b1[89]\d\d\b/g)].length) return no('history');
  const flags = [];
  const x = xLink(JSON.stringify(rec.facets || '') + ext + rec.text);
  const old = looksOld(text, links, post.time);
  if (old && !sub && !first) return no('old'); // news about an earlier event is not a report of one now
  if (old || (x && post.time - xTime(x) > 60 * HOUR)) flags.push('old-footage');
  if (type !== 'ship' && DRILL.test(text)) flags.push('drill');
  if (loc.ambiguous) flags.push('place-ambiguous');
  if (!first || links.length || RELAY.test(rec.text)) flags.push('relayed');
  if (Math.abs(post.time - created) > 15 * 60e3) flags.push('time-mismatch');
  const { ambiguous, cc, ...where } = loc;
  // A post giving away where soldiers are right now is shown as a wider area. It still counts fully as evidence.
  // Convoys and buildups on the move are ordinary events, placed as precisely as the words allow.
  if (type === 'troops' && !/convoy|column|movement|build-?up|moving|crossing|arriving|колон|رتل/iu.test(text)) {
    Object.assign(where, { lat: Math.round(where.lat * 2) / 2, lon: Math.round(where.lon * 2) / 2, radiusKm: Math.max(50, where.radiusKm), place: `Wider area around ${where.place}` });
    flags.push('widened');
  }
  return { uri: post.uri, did: post.did, time: Math.min(created, post.time), type, ...where, flags, link: links[0]?.replace(/[?#].*$/, '') || '', media: media(rec.embed), sig: shingles(text), ...(x && { x }) };
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function shingles(t) { const w = key(t).replace(/[^\p{L}\p{N} ]/gu, ' ').split(/ +/).filter(Boolean), out = new Set(); for (let i = 0; i < Math.max(1, w.length - 2); i++) out.add(hash(w.slice(i, i + 3).join(' '))); return [...out].slice(0, 60); }
export function sameText(a, b) { const s = new Set(b); let n = 0; for (const x of a) if (s.has(x)) n++; return n / Math.max(1, Math.min(a.length, b.length)) > 0.45; }

// ---------- many posts -> incidents ----------
export class Incidents {
  /** saved: what toState() returned, so the recorder can carry on where it stopped. */
  constructor(saved = {}) { this.open = new Map((saved.open || []).map(i => [i.id, i])); this.seenMedia = new Map(saved.media || []); this.byUri = new Map(); for (const i of this.open.values()) for (const p of i._p) this.byUri.set(p.uri, i.id); }
  add(r) {
    if (this.byUri.has(r.uri)) return null;
    for (const m of r.media) { const k = hash(m), t = this.seenMedia.get(k); if (t === undefined) this.seenMedia.set(k, r.time); else { if (r.time - t > 24 * HOUR && !r.flags.includes('old-footage')) r.flags.push('old-footage'); this.seenMedia.set(k, Math.min(t, r.time)); } }
    // News of one event is passed on for hours, so it joins the pin that is there. Someone who heard it just now may mean a new one.
    const gap = (r.flags.includes('relayed') && r.type !== 'siren' ? 10 : 3) * HOUR;
    let best = null, bd = Infinity;
    for (const i of this.open.values()) {
      if (FAMILY[i.type] !== FAMILY[r.type] || r.time - i._last > gap || i._first - r.time > gap) continue;
      const d = km(i, r), lim = Math.max(40, Math.min(150, Math.max(i.radiusKm, r.radiusKm)));
      if (d < lim && d < bd) { best = i; bd = d; }
    }
    if (!best) {
      best = { id: 'bsky-' + hash(r.uri).toString(36) + (r.time % 1e6).toString(36), type: r.type, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm, place: r.place, country: r.country, _first: r.time, _last: r.time, _p: [] };
      this.open.set(best.id, best);
    } else if (r.radiusKm < best.radiusKm && !best._p.some(p => p.flags.includes('widened')) && r.type !== 'ship' && !r.flags.includes('place-ambiguous')) Object.assign(best, { lat: r.lat, lon: r.lon, radiusKm: r.radiusKm, place: r.place, country: r.country });
    best._p.push(r); this.byUri.set(r.uri, best.id); this.#sum(best); return best;
  }
  remove(uri) { const id = this.byUri.get(uri); if (!id) return null; this.byUri.delete(uri); const i = this.open.get(id); if (!i) return null; i._p = i._p.filter(p => p.uri !== uri); if (i._p.length) this.#sum(i); else this.open.delete(id); return id; }
  #sum(i) {
    const good = i._p.filter(p => !p.flags.includes('old-footage')), use = good.length ? good : i._p;
    i._first = Math.min(...use.map(p => p.time)); i._last = Math.max(...use.map(p => p.time));
    // Independent = different account, not the same wording, not the same link, not the same picture.
    const ind = [];
    for (const p of [...good].sort((a, b) => a.time - b.time)) if (!ind.some(q => q.did === p.did || (p.link && p.link === q.link) || p.media.some(m => q.media.includes(m)) || sameText(p.sig, q.sig))) ind.push(p);
    i.authors = ind.length || 1; i.firsthand = new Set(good.filter(p => !p.flags.includes('relayed')).map(p => p.did)).size;
  }
  expire(now, hours) { for (const [id, i] of this.open) if (now - i._last > hours * HOUR) { this.open.delete(id); for (const p of i._p) this.byUri.delete(p.uri); } for (const [k, t] of this.seenMedia) if (now - t > 60 * 24 * HOUR) this.seenMedia.delete(k); }
  toState() { return { open: [...this.open.values()], media: [...this.seenMedia].slice(-50000) }; }
  list() { return [...this.open.values()].map(publicView).sort((a, b) => a.lastSeen < b.lastSeen ? 1 : -1); }
}
export function publicView(i) {
  const all = f => i._p.every(p => p.flags.includes(f)), flags = ['old-footage', 'place-ambiguous', 'relayed', 'time-mismatch', 'drill'].filter(all);
  if (i._p.some(p => p.flags.includes('widened'))) flags.push('widened');
  return { id: i.id, type: i.type, lat: i.lat, lon: i.lon, radiusKm: i.radiusKm, place: i.place, country: i.country, firstSeen: new Date(i._first).toISOString(), lastSeen: new Date(i._last).toISOString(), status: 'unverified', authors: i.authors, firsthand: i.firsthand, confidence: i.authors >= 3 ? 'several' : 'single', flags,
    posts: [...i._p].sort((a, b) => a.flags.length - b.flags.length || a.time - b.time).slice(0, 12).map(p => ({ uri: p.uri, url: postUrl(p.uri), time: new Date(p.time).toISOString(), ...(p.x && { x: p.x }) })) };
}
export const postUrl = uri => { if (uri.startsWith('https://x.com/')) return uri; const [, , did, , rkey] = uri.split('/'); return `https://bsky.app/profile/${did}/post/${rkey}`; };

// ---------- live connection ----------
export function streamUrl(cursor, host = STREAMS[0]) { return `wss://${host}/xrpc/network.bsky.jetstream.subscribeEvents?collections=app.bsky.feed.post&kinds=commit${cursor ? '&cursor=' + cursor : ''}`; }
/** Stream event -> {post} | {deleted: uri} | null */
export function parseEvent(data) {
  const e = JSON.parse(data).payload; if (!e || e.collection !== 'app.bsky.feed.post') return null;
  const uri = `at://${e.did}/${e.collection}/${e.rkey}`, base = { seq: e.seq, time: Date.parse(e.time) };
  return e.operation === 'create' ? { ...base, post: { uri, did: e.did, record: e.record, time: base.time } } : { ...base, deleted: uri };
}
// Light mode for phones: ask for recent matches instead of receiving every post on the network (about 130 MB an hour).
const SEARCHES = ['explosions heard', 'explosion', 'airstrike', 'air raid', 'missile', 'drones', 'air defense', 'warship', 'fighter jets', 'вибухи', 'тривога', 'взрыв', 'انفجار', 'قصف', 'غارة', 'explosiones'];

/**
 * Start the layer. Returns {mode, stop()}.
 *   onIncident(incident)   a new incident, or the same id again with newer details
 *   onRemove(id)           its posts were deleted, or it aged out
 *   onStatus(state, info)  state: 'connecting' | 'live' | 'off'; info: {mode, lastPostAt (ms)}
 *   mode   'auto' | 'stream' | 'poll'. auto picks poll on touch screens and metered connections.
 *   places parsed places.json; fetched from beside this file when left out
 *   hours  how long an incident stays after its last post
 */
export function start({ onIncident, onRemove = () => {}, onStatus = () => {}, places, mode = 'auto', hours = 24, pollSeconds = 60 }) {
  let gaz; const inc = new Incidents(), sent = new Map();
  if (mode === 'auto') { const c = globalThis.navigator?.connection; mode = c?.saveData || c?.type === 'cellular' || globalThis.matchMedia?.('(pointer: coarse)').matches ? 'poll' : 'stream'; }
  let ws, seq = 0, stopped = false, fails = 0, retry, pending, pollTimer, lastPostAt = 0, qi = 0, watchdog;
  let last; const status = state => { if (state !== last || state === 'live' && mode === 'poll') onStatus(last = state, { mode, lastPostAt }); };
  const changed = () => { pending ??= setTimeout(() => { pending = null; inc.expire(Date.now(), hours);
    const now = new Map(inc.list().map(i => [i.id, i]));
    for (const id of sent.keys()) if (!now.has(id)) { sent.delete(id); onRemove(id); }
    for (const [id, i] of now) { const j = JSON.stringify(i); if (sent.get(id) !== j) { sent.set(id, j); onIncident(i); } } }, 1000); };
  const take = p => { const r = classify(p, gaz); if (r && inc.add(r)) changed(); };
  const search = async q => {
    const r = await fetch(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?sort=latest&limit=${qi < SEARCHES.length ? 100 : 25}&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error('search ' + r.status);
    for (const p of (await r.json()).posts) { if (hidden(p)) continue; const t = Date.parse(p.indexedAt); if (Date.now() - t < hours * HOUR) { lastPostAt = Math.max(lastPostAt, t); take({ uri: p.uri, did: p.author.did, record: p.record, time: t }); } }
  };
  // One search at a time, spread evenly, so a full round takes pollSeconds and a phone never sends a burst.
  const poll = async () => {
    if (stopped) return;
    if (!globalThis.document?.hidden) { try { await search(SEARCHES[qi % SEARCHES.length]); fails = 0; status('live'); } catch { fails++; if (fails > 2) status('off'); } qi++; }
    const first = qi < SEARCHES.length; if (stopped) return;
    if (mode === 'stream' && !first) return; // the stream only needs the opening round for what came before it
    pollTimer = setTimeout(poll, fails ? Math.min(300e3, 5e3 * 2 ** fails) : first ? 250 : pollSeconds * 1000 / SEARCHES.length);
  };
  const connect = () => {
    if (stopped || globalThis.document?.hidden) return;
    status('connecting');
    ws = new WebSocket(streamUrl(seq, STREAMS[fails % 2]), ['xrpc.v1.json']);
    const mine = ws, alive = () => { clearTimeout(watchdog); watchdog = setTimeout(() => mine.close(), 30e3); }; alive();
    let said = false;
    ws.onmessage = e => { alive(); if (!said) { said = true; status('live'); } fails = 0; const m = parseEvent(e.data); if (!m) return; seq = m.seq; lastPostAt = m.time; if (m.deleted) { if (inc.remove(m.deleted)) changed(); } else take(m.post); };
    ws.onclose = () => { clearTimeout(watchdog); if (ws !== mine || stopped) return; ws = null; if (globalThis.document?.hidden) return status('off'); fails++; status(fails > 3 ? 'off' : 'connecting'); clearTimeout(retry); retry = setTimeout(connect, Math.min(60e3, 1e3 * 2 ** fails)); };
  };
  const onVis = () => { if (mode !== 'stream') return; if (document.hidden) { ws?.close(); } else if (!ws) { clearTimeout(retry); fails = 0; connect(); } };
  globalThis.document?.addEventListener('visibilitychange', onVis);
  status('connecting');
  (places ? Promise.resolve(places) : fetch(new URL('./places.json', import.meta.url)).then(r => { if (!r.ok) throw new Error('places ' + r.status); return r.json(); }))
    .then(p => { if (stopped) return; gaz = new Gazetteer(p); if (mode === 'stream') connect(); poll(); }, () => status('off'));
  const sweep = setInterval(changed, 10 * 60e3);
  return { mode, stop() { stopped = true; clearInterval(sweep); ws?.close(); [retry, pending, pollTimer, watchdog].forEach(clearTimeout); globalThis.document?.removeEventListener('visibilitychange', onVis); } };
}
const hidden = p => [...(p.labels || []), ...(p.author?.labels || [])].some(l => !l.neg && /^(!hide|!takedown|!no-unauthenticated|porn|sexual|nudity|spam|impersonation|misleading)$/.test(l.val));

/**
 * Fetch what a report's posts say, at the moment someone opens it. Deleted posts, and authors who asked
 * not to be shown to signed-out readers, simply do not come back. Usernames are left out on purpose.
 * Do not call this for incidents flagged 'widened'; link to the posts instead. Show text with textContent only.
 */
export async function loadPosts(uris) {
  const out = uris.filter(u => xLink(u)).map(u => ({ uri: u, url: u, source: 'X', text: '', time: new Date(xTime(u)).toISOString(), graphic: false, hasMedia: false }));
  uris = uris.filter(u => u.startsWith('at://'));
  for (let i = 0; i < uris.length; i += 25) {
    const r = await fetch('https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?' + uris.slice(i, i + 25).map(u => 'uris=' + encodeURIComponent(u)).join('&'));
    if (!r.ok) throw new Error('posts ' + r.status);
    for (const p of (await r.json()).posts) if (!hidden(p)) out.push({ uri: p.uri, url: postUrl(p.uri), source: 'Bluesky', text: p.record.text.replace(/@[\w.-]+/g, '@…'), time: p.record.createdAt, graphic: (p.labels || []).some(l => /graphic|gore/.test(l.val)), hasMedia: /images|video/.test(p.embed?.$type || '') });
  }
  return out;
}

/** Show an X post in `box` with X's own free embed. Call it only when somebody asks to see the post: it loads X's script. */
export async function showX(url, box) {
  if (!globalThis.twttr?.widgets) await new Promise((ok, no) => { const el = document.createElement('script'); el.src = 'https://platform.x.com/widgets.js'; el.async = true; el.onload = ok; el.onerror = () => no(new Error('X did not load')); document.head.append(el); });
  await new Promise(ok => globalThis.twttr.ready(ok));
  const el = await Promise.race([globalThis.twttr.widgets.createTweet(url.split('/').pop(), box, { dnt: true, theme: 'dark' }), new Promise(ok => setTimeout(ok, 15e3))]);
  if (!el && !box.querySelector('iframe')) throw new Error('X post not available');
}
