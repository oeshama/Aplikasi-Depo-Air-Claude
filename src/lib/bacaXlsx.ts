import { unzipSync, strFromU8 } from 'fflate';

// Pembaca berkas Excel (.xlsx) sederhana: hanya nilai sel (teks dan angka) per lembar. Rumus dibaca dari hasil hitungnya.
// Cukup untuk berkas dari Excel, Google Sheets, LibreOffice, maupun yang dibuat aplikasi ini.

export type LembarTerbaca = Record<string, string[][]>;

const buka = (t: string) => t
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

function teksDari(xml: string): string {
  const potong = Array.from(xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g));
  return buka(potong.map(m => m[1]).join(''));
}

function kolomKeIndeks(ref: string): number {
  const h = (ref.match(/^[A-Z]+/) || ['A'])[0];
  let n = 0;
  for (const c of h) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

export function bacaXlsx(data: Uint8Array): LembarTerbaca {
  const f = unzipSync(data);
  const baca = (p: string) => (f[p] ? strFromU8(f[p]) : '');
  const bersamaXml = baca('xl/sharedStrings.xml');
  const bersama = Array.from(bersamaXml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)).map(m => teksDari(m[1]));

  const wb = baca('xl/workbook.xml');
  const rels = baca('xl/_rels/workbook.xml.rels');
  const peta = new Map<string, string>();
  Array.from(rels.matchAll(/<Relationship\s[^>]*>/g)).forEach(m => {
    const id = (m[0].match(/\bId="([^"]*)"/) || [])[1];
    const target = (m[0].match(/\bTarget="([^"]*)"/) || [])[1];
    if (id && target) peta.set(id, target.startsWith('/') ? target.slice(1) : 'xl/' + target);
  });

  const hasil: LembarTerbaca = {};
  Array.from(wb.matchAll(/<sheet\s[^>]*>/g)).forEach(m => {
    const nama = buka((m[0].match(/\bname="([^"]*)"/) || [])[1] || '');
    const rid = (m[0].match(/\br:id="([^"]*)"/) || [])[1];
    const path = rid ? peta.get(rid) : undefined;
    if (!nama || !path || !f[path]) return;
    const xml = strFromU8(f[path]);
    const baris: string[][] = [];
    Array.from(xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)).forEach(r => {
      const rowTag = r[0].match(/^<row\s[^>]*\br="(\d+)"/);
      const idx = rowTag ? Number(rowTag[1]) - 1 : baris.length;
      const sel: string[] = [];
      Array.from(r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)).forEach(c => {
        const attr = c[1];
        const ref = (attr.match(/\br="([A-Z]+\d+)"/) || [])[1];
        if (!ref) return;
        const tipe = (attr.match(/\bt="([^"]*)"/) || [])[1];
        const isi = c[2] || '';
        let nilai = '';
        if (tipe === 's') {
          const v = (isi.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          nilai = v !== undefined ? (bersama[Number(v)] ?? '') : '';
        } else if (tipe === 'inlineStr') {
          nilai = teksDari(isi);
        } else {
          const v = (isi.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          nilai = v !== undefined ? buka(v) : '';
          if (tipe === 'b') nilai = nilai === '1' ? 'Ya' : 'Tidak';
        }
        sel[kolomKeIndeks(ref)] = nilai;
      });
      for (let i = 0; i < sel.length; i++) if (sel[i] === undefined) sel[i] = '';
      baris[idx] = sel;
    });
    for (let i = 0; i < baris.length; i++) if (!baris[i]) baris[i] = [];
    hasil[nama] = baris;
  });
  return hasil;
}
