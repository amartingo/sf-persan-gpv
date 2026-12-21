#!/usr/bin/env node
// Cargador portable de los datos base del paquete Consumer Goods Cloud
// (recurso estático cgcloud__RetailRepositoryData: import.json + un CSV por objeto).
//
// Por qué hace falta: los CSV del paquete no se cargan tal cual con Data Loader:
//   - las columnas son etiquetas, no nombres API (y hay etiquetas repetidas: "Code", "Sort");
//   - fechas en formato US (MM/DD/YYYY);
//   - lookups por HKey, un campo que no existe en la org (se resuelve con el CSV del padre);
//   - record types por nombre; Sales Orgs de demo que no interesan.
//
// Requisitos: Node 18+ y Salesforce CLI (`sf`) con sesión abierta en la org (`sf org login web -a <alias>`).
//
// Uso:
//   node load-cg-repository.mjs --data <carpeta con import.json> --list
//   node load-cg-repository.mjs --data <carpeta> --org <alias> --blocks 24,25,26,27,28,29,30,31            (simulación)
//   node load-cg-repository.mjs --data <carpeta> --org <alias> --blocks 24,25,26,27,28,29,30,31 --apply    (carga)
//
// Opciones:
//   --data <dir>         Carpeta del recurso descomprimido (obligatoria).
//   --org <alias>        Alias o username de la CLI (obligatoria salvo con --list).
//   --blocks <n,n,...>   sortOrder de import.json a cargar, separados por comas (no admite rangos).
//   --apply              Escribe en la org. Sin él solo valida el mapeo y genera los CSV en --out.
//   --out <dir>          Carpeta de salida (por defecto ./out). Caché de describes por org dentro.
//   --sf <comando>       Ejecutable de la CLI (por defecto la variable SF_CMD o "sf").
//   --api <versión>      Versión de la API REST (por defecto la de la org según `sf org display`).
//   --sales-orgs <a,b>   Solo filas de esas Sales Orgs (p. ej. 0001); las filas sin Sales Org se cargan.
//   --include <regex>    Solo filas que cumplan la regex (sobre la fila unida por comas).
//   --exclude <regex>    Quita las filas que cumplan la regex.
//   --override <json>    Fuerza valores por campo API, p. ej. '{"cgcloud__Active__c":"false"}'.
//   --allow-existing     Carga aunque el objeto destino ya tenga registros (ver aviso).
//   --refresh-cache      Vuelve a leer los describes de la org.
//
// AVISO: no es idempotente. Cada --apply inserta: relanzar un bloque duplica registros.
// Por eso, con --apply, un bloque cuyo objeto ya tiene registros se salta salvo --allow-existing.
// La simulación informa de cuántos registros hay ya en cada objeto (registrosExistentes).
//
// Salida: una línea JSON por bloque (filas, columnas sin mapear, lookups sin resolver, resultado)
// y el CSV transformado en --out/<sortOrder>_<objeto>.csv.

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// ---------- argumentos ----------
const argv = process.argv.slice(2);
const flag = name => argv.includes(name);
function opt(name, def) {
  const i = argv.indexOf(name);
  if (i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) return argv[i + 1];
  return def;
}
function fail(msg) { console.error('ERROR: ' + msg); process.exit(1); }

const DATA = opt('--data');
if (!DATA) fail('falta --data <carpeta con import.json>');
if (!fs.existsSync(path.join(DATA, 'import.json'))) fail(`no existe ${path.join(DATA, 'import.json')}`);
const plan = JSON.parse(fs.readFileSync(path.join(DATA, 'import.json'), 'utf8')).metadata;

if (flag('--list')) {
  for (const p of [...plan].sort((a, b) => a.sortOrder - b.sortOrder))
    console.log(`${String(p.sortOrder).padStart(3)}  ${p.sObjectAPIName.padEnd(45)} ${String(p.count ?? '').padStart(6)}  ${p.fileName}`);
  process.exit(0);
}

const ORG = opt('--org');
if (!ORG) fail('falta --org <alias>');
const orders = (opt('--blocks', '') || '').split(',').map(s => s.trim()).filter(Boolean).map(Number);
if (!orders.length || orders.some(isNaN)) fail('falta --blocks <n,n,...> (usa --list para ver los bloques)');
const APPLY = flag('--apply');
const ALLOW_EXISTING = flag('--allow-existing');
const SF = opt('--sf', process.env.SF_CMD || 'sf');
const OUT = path.resolve(opt('--out', 'out'));
const SALES_ORGS = (opt('--sales-orgs', '') || '').split(',').map(s => s.trim()).filter(Boolean);
const INCLUDE = opt('--include') ? new RegExp(opt('--include')) : null;
const EXCLUDE = opt('--exclude') ? new RegExp(opt('--exclude')) : null;
let OVERRIDES = {};
try { OVERRIDES = JSON.parse(opt('--override', '{}')); } catch { fail('--override no es JSON válido'); }
fs.mkdirSync(OUT, { recursive: true });

// ---------- CLI ----------
function sfJson(cmd) {
  const out = execSync(`"${SF}" ${cmd} --json`, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  return JSON.parse(out);
}
const query = soql => sfJson(`data query -o "${ORG}" -q "${soql}"`).result;

let API = opt('--api');
if (!API) {
  try { API = sfJson(`org display -o "${ORG}"`).result.apiVersion; } catch { /* sin sesión: lo dirá la primera consulta */ }
  API = API || '62.0';
}

// ---------- CSV RFC 4180 ----------
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = []; let row = []; let field = ''; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c === '\r') { /* se ignora */ }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.length > 1 || (r.length === 1 && r[0] !== ''));
}
function toCsv(rows) {
  return rows.map(r => r.map(v => {
    v = v ?? '';
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(',')).join('\n') + '\n';
}

// ---------- describes (caché en disco por org) ----------
const CACHE_DIR = path.join(OUT, 'describe_cache_' + ORG.replace(/[^A-Za-z0-9_.-]/g, '_'));
if (flag('--refresh-cache')) fs.rmSync(CACHE_DIR, { recursive: true, force: true });
fs.mkdirSync(CACHE_DIR, { recursive: true });
const describeCache = {};
function describe(obj) {
  if (describeCache[obj]) return describeCache[obj];
  const f = path.join(CACHE_DIR, obj + '.json');
  if (!fs.existsSync(f)) {
    const d = sfJson(`sobject describe -o "${ORG}" -s ${obj}`).result;
    fs.writeFileSync(f, JSON.stringify({ name: d.name, fields: d.fields.map(x => ({ name: x.name, label: x.label, type: x.type, createable: x.createable, referenceTo: x.referenceTo, relationshipName: x.relationshipName })) }), 'utf8');
  }
  return (describeCache[obj] = JSON.parse(fs.readFileSync(f, 'utf8')));
}
const ALL_OBJ_FILE = path.join(CACHE_DIR, '_objects.json');
let ALL_OBJECTS = null;
function allObjects() {
  if (!ALL_OBJECTS) {
    if (!fs.existsSync(ALL_OBJ_FILE)) fs.writeFileSync(ALL_OBJ_FILE, JSON.stringify(sfJson(`sobject list -o "${ORG}" --sobject all`).result), 'utf8');
    ALL_OBJECTS = new Set(JSON.parse(fs.readFileSync(ALL_OBJ_FILE, 'utf8')));
  }
  return ALL_OBJECTS;
}
// import.json trae los nombres sin namespace: se prueba cgc_sync__, cgcloud__ y sin prefijo
function resolveObject(name) {
  for (const ns of ['cgc_sync__', 'cgcloud__', '']) { const full = name.startsWith(ns) ? name : ns + name; if (allObjects().has(full)) return full; }
  throw new Error('Objeto no encontrado en la org: ' + name);
}
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
function buildFieldMap(obj, includeAll = false) {
  const d = describe(obj); const m = {};
  for (const f of d.fields) { if (f.createable || includeAll) m[norm(f.label)] ??= f; }
  // el nombre API manda sobre la etiqueta (hay etiquetas repetidas)
  for (const f of d.fields) {
    if (!f.createable && !includeAll) continue;
    const local = f.name.replace(/^(cgc_sync__|cgcloud__)/, '').replace(/__c$/, '');
    m[norm(local)] = f; m[norm(f.name)] = f;
  }
  return m;
}

// ---------- HKey -> Id con el CSV del propio padre (HKey no existe como campo) ----------
const hkeyCache = {};
function hkeyIndex(parentObj) {
  if (hkeyCache[parentObj]) return hkeyCache[parentObj];
  const index = {};
  const pmap = buildFieldMap(parentObj, true);
  const soField = pmap[norm('Sales_Org__c')] ? pmap[norm('Sales_Org__c')].name : null;
  const byName = {};
  for (const r of query(`SELECT Id, Name${soField ? ', ' + soField : ''} FROM ${parentObj}`).records)
    byName[(r.Name + '|' + (soField ? (r[soField] || '') : '')).toLowerCase()] = r.Id;
  for (const p of plan.filter(p => { try { return resolveObject(p.sObjectAPIName) === parentObj; } catch { return false; } })) {
    const rows = parseCsv(fs.readFileSync(path.join(DATA, p.fileName), 'utf8'));
    const h = rows[0].map(norm);
    const hk = h.indexOf('hkey');
    const nameCol = rows[0].findIndex(x => { const f = pmap[norm(x)]; return f && f.name === 'Name'; });
    const soCol = h.indexOf(norm('Sales Org'));
    if (hk < 0 || nameCol < 0) continue;
    for (const r of rows.slice(1)) {
      const key = (r[nameCol] + '|' + (soField && soCol >= 0 ? r[soCol] : '')).toLowerCase();
      if (byName[key]) index[(r[hk] || '').toLowerCase()] = byName[key];
    }
  }
  return (hkeyCache[parentObj] = index);
}
function toIsoDate(v) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v || ''); if (!m) return v;
  return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

// ---------- carga ----------
const unknown = orders.filter(o => !plan.some(p => p.sortOrder === o));
if (unknown.length) fail('bloques que no están en import.json: ' + unknown.join(','));
let hadErrors = false;

for (const item of plan.filter(p => orders.includes(p.sortOrder)).sort((a, b) => a.sortOrder - b.sortOrder)) {
  const obj = resolveObject(item.sObjectAPIName);
  const rows = parseCsv(fs.readFileSync(path.join(DATA, item.fileName), 'utf8'));
  const header = rows[0]; let data = rows.slice(1);
  const soIdx = header.findIndex(x => norm(x) === norm('Sales Org'));
  if (SALES_ORGS.length && soIdx >= 0) data = data.filter(r => !r[soIdx] || SALES_ORGS.includes(r[soIdx]));
  if (EXCLUDE) data = data.filter(r => !EXCLUDE.test(r.join(',')));
  if (INCLUDE) data = data.filter(r => INCLUDE.test(r.join(',')));
  const fmap = buildFieldMap(obj);
  const lookups = item.fieldMappings || [];
  const cols = []; const unmapped = [];

  header.forEach((h, idx) => {
    const lk = lookups.find(l => l.csvFieldName === h);
    if (/^recordtype\.(description|recordtypename)$/i.test(h)) return; // el tipo de registro va por recordtype.name
    if (lk && !/^recordtype\./i.test(h)) { cols.push({ idx, lookup: lk }); return; }
    const f = fmap[norm(h)];
    if (f) { cols.push({ idx, field: f }); return; }
    if (/^recordtype\.(name|developername)$/i.test(h)) {
      const index = {};
      for (const r of query(`SELECT Id, Name, DeveloperName FROM RecordType WHERE SobjectType='${obj}'`).records) { index[r.Name.toLowerCase()] = r.Id; index[r.DeveloperName.toLowerCase()] = r.Id; }
      cols.push({ idx, field: { name: 'RecordTypeId', type: 'reference' }, rel: true, index });
      return;
    }
    // relación genérica: <rel>__r.<campo del padre>
    const m = /^(.+?)__r\.(.+)$/i.exec(h);
    if (m) {
      const rel = norm(m[1]);
      const ref = describe(obj).fields.find(x => x.type === 'reference' && x.createable && x.relationshipName &&
        norm(x.relationshipName.replace(/^(cgc_sync__|cgcloud__)/i, '').replace(/__r$/i, '')) === rel);
      if (ref) {
        const parentObj = ref.referenceTo[0];
        const pk = buildFieldMap(parentObj, true)[norm(m[2])];
        const index = {};
        if (!pk && norm(m[2]) === 'hkey') Object.assign(index, hkeyIndex(parentObj));
        if (pk) for (const r of query(`SELECT Id, ${pk.name} FROM ${parentObj}`).records) if (r[pk.name] != null) index[String(r[pk.name]).toLowerCase()] = r.Id;
        cols.push({ idx, field: ref, rel: true, index });
        return;
      }
    }
    unmapped.push(h);
  });

  // lookups declarados en import.json (fieldMappings)
  for (const c of cols.filter(c => c.lookup)) {
    const lf = fmap[norm(c.lookup.lookupFieldName)];
    if (!lf) { unmapped.push(c.lookup.csvFieldName + ' (lookup ' + c.lookup.lookupFieldName + ')'); c.skip = true; continue; }
    const parentObj = lf.referenceTo[0];
    const keyField = (buildFieldMap(parentObj, true)[norm(c.lookup.mappedParentFieldName)] || {}).name;
    c.field = lf; c.index = {};
    if (keyField) {
      for (const r of query(`SELECT Id, ${keyField} FROM ${parentObj}`).records) c.index[(r[keyField] || '').toLowerCase()] = r.Id;
    } else if (norm(c.lookup.mappedParentFieldName) === 'hkey' && parentObj === 'cgc_sync__Sync_Mobile_App_PL_Map__c') {
      // en los mapeos de picklist la HKey es Objeto.Campo
      for (const r of query(`SELECT Id, cgc_sync__Object__c, cgc_sync__Field__c FROM ${parentObj}`).records) c.index[`${r.cgc_sync__Object__c}.${r.cgc_sync__Field__c}`.toLowerCase()] = r.Id;
    } else if (norm(c.lookup.mappedParentFieldName) === 'hkey') {
      Object.assign(c.index, hkeyIndex(parentObj));
    }
  }

  const useCols = cols.filter(c => !c.skip);
  const outRows = [useCols.map(c => c.field.name)];
  let missingLookups = 0;
  for (const r of data) {
    outRows.push(useCols.map(c => {
      const v = r[c.idx] ?? '';
      if (c.lookup || c.rel) { const id = c.index[v.toLowerCase()]; if (v && !id) missingLookups++; return id || ''; }
      if (OVERRIDES[c.field.name] !== undefined) return OVERRIDES[c.field.name];
      if (c.field.type === 'boolean') return /^true$/i.test(v) ? 'true' : 'false';
      if (c.field.type === 'date') return toIsoDate(v);
      if (c.field.type === 'datetime' && /^\d{1,2}\/\d{1,2}\/\d{4}/.test(v)) return toIsoDate(v.slice(0, 10)) + 'T00:00:00Z';
      return v;
    }));
  }
  const outFile = path.join(OUT, `${String(item.sortOrder).padStart(2, '0')}_${obj}.csv`);
  fs.writeFileSync(outFile, toCsv(outRows), 'utf8');

  const existing = query(`SELECT COUNT() FROM ${obj}`).totalSize;
  const info = { bloque: item.sortOrder, objeto: obj, filas: data.length, esperadoPaquete: item.count, columnas: useCols.length, sinMapear: unmapped, lookupsSinResolver: missingLookups, registrosExistentes: existing, csv: outFile };

  if (APPLY && existing > 0 && !ALLOW_EXISTING) {
    info.resultado = { saltado: `el objeto ya tiene ${existing} registros; relanzar duplicaría. Usa --allow-existing si de verdad quieres cargar.` };
  } else if (APPLY && data.length <= 2000) {
    // REST sObject Collections, lotes de 200
    const fields = outRows[0]; let ok = 0; const errs = {};
    const bodyFile = path.join(OUT, `_body_${item.sortOrder}.json`);
    for (let i = 1; i < outRows.length; i += 200) {
      const records = outRows.slice(i, i + 200).map(row => {
        const rec = { attributes: { type: obj } };
        row.forEach((v, k) => { if (v !== '' && v != null) rec[fields[k]] = v; });
        return rec;
      });
      fs.writeFileSync(bodyFile, JSON.stringify({ allOrNone: false, records }), 'utf8');
      let res;
      try {
        res = JSON.parse(execSync(`"${SF}" api request rest /services/data/v${API}/composite/sobjects -o "${ORG}" -X POST --body @"${bodyFile}" -H "Content-Type: application/json"`, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }));
      } catch (e) { res = records.map(() => ({ success: false, errors: [{ message: (e.stdout || e.message || '').toString().slice(0, 300) }] })); }
      for (const r of res) {
        if (r.success) ok++;
        else { const k = (r.errors || []).map(x => (x.statusCode ? x.statusCode + ': ' : '') + x.message).join(' | ').slice(0, 180); errs[k] = (errs[k] || 0) + 1; }
      }
    }
    fs.rmSync(bodyFile, { force: true });
    info.resultado = { modo: 'REST', exitosos: ok, fallidos: data.length - ok };
    if (Object.keys(errs).length) info.motivosFallo = errs;
  } else if (APPLY) {
    // Bulk API para bloques grandes
    try {
      const res = sfJson(`data import bulk -o "${ORG}" -s ${obj} -f "${outFile}" --line-ending LF --wait 15`);
      info.resultado = { modo: 'Bulk', procesados: res.result.processedRecords, exitosos: res.result.successfulRecords, fallidos: res.result.failedRecords, jobId: res.result.jobId };
    } catch (e) {
      const msg = (e.stdout || '').toString();
      try { const j = JSON.parse(msg); info.resultado = { error: j.message, jobId: j.data && j.data.jobId }; } catch { info.resultado = { error: msg.slice(0, 800) || e.message }; }
    }
    const jobId = info.resultado && info.resultado.jobId;
    if (jobId && (info.resultado.fallidos > 0 || info.resultado.error)) {
      try {
        execSync(`"${SF}" data bulk results -o "${ORG}" --job-id ${jobId} --json`, { cwd: OUT, stdio: 'ignore' });
        const failFile = fs.readdirSync(OUT).find(f => f.startsWith(jobId) && /fail/i.test(f));
        if (failFile) {
          const fr = parseCsv(fs.readFileSync(path.join(OUT, failFile), 'utf8'));
          const ei = fr[0].findIndex(h => /sf__Error/i.test(h));
          const counts = {};
          for (const r of fr.slice(1)) { const k = (r[ei] || '').slice(0, 160); counts[k] = (counts[k] || 0) + 1; }
          info.motivosFallo = counts;
        }
      } catch { /* sin detalle */ }
    }
  }
  if (info.resultado && (info.resultado.fallidos > 0 || info.resultado.error)) hadErrors = true;
  console.log(JSON.stringify(info));
}
if (!APPLY) console.log('Simulación: no se ha escrito nada en la org. Repite con --apply para cargar.');
process.exit(hadErrors ? 2 : 0);
