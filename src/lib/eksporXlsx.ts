import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';

// Pembuat berkas Excel (.xlsx) dan CSV yang berdiri sendiri (tanpa data aplikasi), supaya mudah diuji.
// Hanya satu lembar, baris judul dibekukan, ada filter, dan sel tautan memakai rumus HYPERLINK.

export type Sel = string | number | { tautan: string; teks: string } | null | undefined;

export interface KolomEkspor {
  judul: string;
  lebar: number;                                   // lebar kolom (satuan karakter)
  gaya?: 'teks' | 'angka' | 'koordinat';           // teks: nomor HP dll (angka nol di depan tetap); koordinat: 6 desimal
}

const GAYA = { default: 0, judul: 1, angka: 2, koordinat: 3, teks: 4, tautan: 5 };

const bersih = (t: string) => t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const esc = (t: string) => bersih(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function hurufKolom(i: number): string {
  let n = i + 1;
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function selXml(ref: string, nilai: Sel, gaya: KolomEkspor['gaya']): string {
  if (nilai === null || nilai === undefined || nilai === '') return '';
  if (typeof nilai === 'object') {
    const rumus = `HYPERLINK("${bersih(nilai.tautan).replace(/"/g, '""')}","${bersih(nilai.teks).replace(/"/g, '""')}")`;
    return `<c r="${ref}" s="${GAYA.tautan}" t="str"><f>${esc(rumus)}</f><v>${esc(nilai.teks)}</v></c>`;
  }
  if (typeof nilai === 'number') {
    if (!Number.isFinite(nilai)) return '';
    return `<c r="${ref}" s="${gaya === 'koordinat' ? GAYA.koordinat : GAYA.angka}"><v>${nilai}</v></c>`;
  }
  return `<c r="${ref}" s="${gaya === 'teks' ? GAYA.teks : GAYA.default}" t="inlineStr"><is><t xml:space="preserve">${esc(nilai)}</t></is></c>`;
}

export function buatXlsx(namaSheet: string, kolom: KolomEkspor[], baris: Sel[][]): Uint8Array {
  const awalXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const nama = esc(namaSheet.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Data');

  const barisJudul = `<row r="1">${kolom.map((k, i) => `<c r="${hurufKolom(i)}1" s="${GAYA.judul}" t="inlineStr"><is><t>${esc(k.judul)}</t></is></c>`).join('')}</row>`;
  const barisData = baris.map((b, r) => {
    const sel = kolom.map((k, i) => selXml(`${hurufKolom(i)}${r + 2}`, b[i], k.gaya)).join('');
    return `<row r="${r + 2}">${sel}</row>`;
  }).join('');
  const akhir = `${hurufKolom(Math.max(0, kolom.length - 1))}${baris.length + 1}`;

  const sheet = `${awalXml}<worksheet xmlns="${ns}">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${kolom.map((k, i) => `<col min="${i + 1}" max="${i + 1}" width="${k.lebar}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${barisJudul}${barisData}</sheetData>` +
    `<autoFilter ref="A1:${akhir}"/></worksheet>`;

  const styles = `${awalXml}<styleSheet xmlns="${ns}">` +
    `<numFmts count="1"><numFmt numFmtId="164" formatCode="0.000000"/></numFmts>` +
    `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font></fonts>` +
    `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0369A1"/><bgColor indexed="64"/></patternFill></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="6">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf>` +
    `<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
    `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
    `<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
    `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
    `</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  const berkas = {
    '[Content_Types].xml': strToU8(`${awalXml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`${awalXml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`${awalXml}<workbook xmlns="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nama}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${awalXml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(styles),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  };
  return zipSync(berkas, { level: 6 });
}

// CSV (UTF-8 dengan BOM supaya huruf dan tanda baca terbaca benar). Pemisah koma, cocok untuk impor ke Google Sheets.
export function buatCsv(kolom: KolomEkspor[], baris: Sel[][]): string {
  const kutip = (v: string) => `"${bersih(v).replace(/"/g, '""')}"`;
  const nilai = (s: Sel): string => {
    if (s === null || s === undefined) return '';
    if (typeof s === 'object') return kutip(s.tautan);
    if (typeof s === 'number') return Number.isFinite(s) ? String(s) : '';
    return kutip(s);
  };
  const garis = [kolom.map(k => kutip(k.judul)).join(',')];
  baris.forEach(b => garis.push(kolom.map((_, i) => nilai(b[i])).join(',')));
  return '﻿' + garis.join('\r\n') + '\r\n';
}

// Banyak lembar dalam satu berkas: tiap lembar dibuat dengan buatXlsx lalu digabung (gaya sel dipakai bersama).
export interface LembarXlsx { nama: string; kolom: KolomEkspor[]; baris: Sel[][] }

export function buatXlsxBanyak(lembar: LembarXlsx[]): Uint8Array {
  const awalXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const bagian = lembar.map(l => unzipSync(buatXlsx(l.nama, l.kolom, l.baris)));
  const nama = (l: LembarXlsx) => esc(l.nama.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Data');
  const berkas: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`${awalXml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${lembar.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': bagian[0]['_rels/.rels'],
    'xl/workbook.xml': strToU8(`${awalXml}<workbook xmlns="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${lembar.map((l, i) => `<sheet name="${nama(l)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${awalXml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lembar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${lembar.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': bagian[0]['xl/styles.xml'],
  };
  bagian.forEach((b, i) => { berkas[`xl/worksheets/sheet${i + 1}.xml`] = b['xl/worksheets/sheet1.xml']; });
  void strFromU8;
  return zipSync(berkas, { level: 6 });
}
