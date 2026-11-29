/** Classeur FICTIF qui reproduit la forme du tableau de visibilité (aucune donnée réelle). */
import { strToU8, zipSync } from 'fflate';

const str = (ref: string, text: string, s = 0) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t>${text}</t></is></c>`;
const num = (ref: string, n: number, s: number) => `<c r="${ref}" s="${s}"><v>${n}</v></c>`;
const cols = 'ABCDEFGHIJKLMNO';
const row = (n: number, cells: Record<string, string | number>) => `<row r="${n}" ht="27" customHeight="1">${[...cols].map((c) => {
  const v = cells[c]; const s = 'GHIJK'.includes(c) ? (v ? 2 : 0) : 0;
  return v === undefined ? `<c r="${c}${n}" s="${s}"/>` : typeof v === 'number' ? num(`${c}${n}`, v, 1) : str(`${c}${n}`, v, s);
}).join('')}</row>`;

export function fixtureWorkbook(): Uint8Array {
  const rows = [
    row(1, { A: 'Visibilité DÉMO' }),
    `<row r="3">${str('A3', 'Semaine actuelle :')}${num('B3', 48, 0)}${str('C3', '23/11 au 27/11')}</row>`,
    row(4, { G: 'Semaine 48', H: 'Semaine 49', I: 'Semaine 50', J: 'Semaine 51', K: 'Semaine 52', L: 'ETAT le 27/11' }),
    row(5, { A: 'Entreprise', B: 'Lot', C: 'Zone', D: 'Tâche', E: 'Début prévu', F: 'Fin prévue', G: '23/11 - 27/11', H: '30/11 - 04/12', I: '07/12 - 11/12', J: '14/12 - 18/12', K: '21/12 - 24/12', M: 'QUI ?', N: 'QUOI ?', O: 'QUAND ?' }),
    row(6, { A: 'ALFA', B: 'Lot un', C: 'R+1', D: 'Pose réseaux', E: 46349, G: '●', H: '●', L: 'En cours' }),
    row(7, { B: 'Lot un', C: 'R+2', D: 'Essais', E: 'à confirmer', H: '●', L: 'Bloqué', M: 'BRAVO', N: 'Attente support' }),
    row(8, {}),
    row(9, { A: 'BRAVO', B: 'Lot deux', D: 'Supports', G: '●', L: 'À faire' }),
    row(10, { B: 'Lot deux', D: 'Reprises', I: '●', L: 'À faire' }),
  ].join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:O10"/><sheetData>${rows}</sheetData><mergeCells count="2"><mergeCell ref="A6:A8"/><mergeCell ref="A9:A10"/></mergeCells><conditionalFormatting sqref="L6:L10"><cfRule type="containsText" dxfId="0" priority="1" operator="containsText" text="Bloqué"><formula>NOT(ISERROR(SEARCH("Bloqué",L6)))</formula></cfRule></conditionalFormatting><dataValidations count="1"><dataValidation type="list" sqref="L6:L10"><formula1>"À faire,En cours,Bloqué,Terminé"</formula1></dataValidation></dataValidations></worksheet>`;
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const files: Record<string, string> = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0"?><workbook ${ns} xmlns:r="${rel}"><sheets><sheet name="visibilite" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<?xml version="1.0"?><styleSheet ${ns}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><sz val="18"/><color rgb="FF0070C0"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="16" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><dxfs count="1"><dxf><fill><patternFill><bgColor rgb="FFFFC7CE"/></patternFill></fill></dxf></dxfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet,
    'customXml/item1.xml': '<?xml version="1.0"?><meta>conserve</meta>',
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
