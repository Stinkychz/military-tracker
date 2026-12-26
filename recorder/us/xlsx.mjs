// Reads the cells of a small .xlsx file (a zip of XML files) with no packages.
import zlib from 'node:zlib';
import { decode } from '../official/parse.mjs';

function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not an xlsx file');
  const files = {};
  for (let i = 0, p = buf.readUInt32LE(end + 16); i < buf.readUInt16LE(end + 10); i++) {
    const [method, size, nameLen, extra, comment, at] = [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20), buf.readUInt16LE(p + 28), buf.readUInt16LE(p + 30), buf.readUInt16LE(p + 32), buf.readUInt32LE(p + 42)];
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(start, start + size);
    files[buf.toString('utf8', p + 46, p + 46 + nameLen)] = () => (method ? zlib.inflateRawSync(raw) : raw).toString('utf8');
    p += 46 + nameLen + extra + comment;
  }
  return files;
}
const texts = (xml) => decode([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
const colOf = (ref) => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Every sheet, in file order, as rows of cell values (numbers stay numbers). */
export function sheets(buf) {
  const files = unzip(buf);
  const shared = [...(files['xl/sharedStrings.xml']?.() || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  return Object.keys(files).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort().map((n) =>
    [...files[n]().matchAll(/<row\b[^>]*?>([\s\S]*?)<\/row>/g)].map(([, row]) => {
      const out = [];
      for (const [, attrs, body = ''] of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attrs.match(/\bt="(\w+)"/)?.[1], v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        out[colOf(attrs.match(/\br="([A-Z]+\d+)"/)[1])] = type === 's' ? shared[+v] : type === 'inlineStr' ? texts(body) : type === 'str' ? decode(v ?? '') : v === undefined ? null : +v;
      }
      return Array.from(out, (x) => x ?? null);
    }));
}
