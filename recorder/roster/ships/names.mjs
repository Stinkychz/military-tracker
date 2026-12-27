// Ways to compare names that different lists write differently.
export const slug = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/[đĐ]/g, 'd').replace(/[ıİ]/g, 'i').replace(/ß/g, 'ss').replace(/[æÆ]/g, 'ae').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
export const PREFIX = /^(uss|usns|uscgc|usav|hms|hmas|hmcs|hmnzs|hmbs|hmjs|hmpngs|hmc|ins|icgs|pns|pmss|bns|cgs|kri|kn|kd|rss|roks|js|jds|hnlms|hdms|hswms|hnoms|knm|nocgv|kv|sps|esps|ara|bap|arm|arc|orp|tcg|nrp|rfa|slns|slcgs|brp|le|sas|nns|gns|fgs|rocs|ccgs|nms|hs|htms|iris|bae|eml|kdb|bcgs|cns|rfs|ans|hmbs|tts|rfns|qens|rou|kns|npv|icgv) /;
export const bare = (s) => slug(s).replace(/-/g, ' ').replace(PREFIX, '');
/** Spellings of Russian names differ: Soobrazitelnyy, Soobrazitelny, Soobrazitelniy. */
export const soft = (s) => bare(s).replace(/yy/g, 'y').replace(/iy\b/g, 'y').replace(/ii\b/g, 'y').replace(/^(?:admiral flota sovetskogo soyuza|admiral flota|fleet admiral|admiral of the fleet) /, 'admiral ');
