#!/usr/bin/env python3
"""Comprueba, como el usuario móvil, el acceso a todo lo que pide la sincronización de CG offline.

Recorre los tracked objects activos de la client app, las named queries y los named fetch trees y verifica con
System.runAs(usuario), sin guardar nada en la org (deploy --dry-run + RunSpecifiedTests):
  - acceso de lectura a cada objeto;
  - FLS de lectura de los campos de sus field sets y Custom_Index_List;
  - FLS de los campos citados en Where/Order By/Dependent lookups y en el SOQL de las named queries.

Uso: python3 scripts/gpv/comprobar-acceso-sync.py [usuario] [client_app]
     (por defecto cgoffline@persan.com y TquilaONE; org con alias validpersan)
Salida: "N0" si no falta nada; si no, la lista de objetos y campos sin acceso.
"""
import json, os, re, subprocess, sys, tempfile

ORG = 'validpersan'
USER = sys.argv[1] if len(sys.argv) > 1 else 'cgoffline@persan.com'
APP = sys.argv[2] if len(sys.argv) > 2 else 'TquilaONE'
NS = 'cgc_sync__'


def q(soql):
    out = subprocess.run(['sf', 'data', 'query', '-o', ORG, '-q', soql, '--json'],
                         capture_output=True, text=True).stdout
    return json.loads(out)['result']['records']


KW = set('select from where and or not in like null true false order by asc desc limit includes excludes '
         'nulls first last today yesterday tomorrow group having with offset'.split())


def tokens(txt):
    out = set()
    for t in re.findall(r'[A-Za-z_][A-Za-z0-9_.]*', re.sub(r"'[^']*'", '', txt or '')):
        if t.lower() in KW or re.match(r'(LAST|NEXT|THIS)_', t):
            continue
        out.add(t)
    return out


tracked = q(f"SELECT {NS}Object_Api_Name__c, {NS}Fieldset_Name_List__c, {NS}Custom_Index_List__c, "
            f"{NS}Where__c, {NS}Where_2__c, {NS}Where_3__c, {NS}Where_4__c, {NS}Order_By__c, "
            f"{NS}Dependent_Lookups__c, {NS}Only_Metadata_Needed__c FROM {NS}Sync_Tracked_Object_Config__c "
            f"WHERE {NS}Active__c = true AND {NS}ClientApp_ID__c = '{APP}'")
named = q(f"SELECT {NS}SOQL_Statement__c FROM {NS}Sync_Named_Query__c")
nft = q(f"SELECT {NS}Object_Api_Name__c, {NS}Join_Field__c, {NS}Parent_Join_Field__c, {NS}Child_Join_Field__c, "
        f"{NS}Where__c, {NS}Where_2__c, {NS}Where_3__c, {NS}Where_4__c FROM {NS}Sync_Named_Fetch_Tree_Nodes__c")
inactivos = q(f"SELECT {NS}Object_Api_Name__c, {NS}Fieldset_Name_List__c FROM {NS}Sync_Tracked_Object_Config__c "
              f"WHERE {NS}Active__c = false AND {NS}ClientApp_ID__c = '{APP}'")

objetos, fieldsets, campos = set(), {}, {}
for r in tracked:
    o = r[f'{NS}Object_Api_Name__c']
    objetos.add(o)
    t = set()
    for k in ('Where__c', 'Where_2__c', 'Where_3__c', 'Where_4__c', 'Order_By__c', 'Dependent_Lookups__c'):
        t |= tokens(r.get(NS + k))
    t |= set(x for x in (r.get(f'{NS}Custom_Index_List__c') or '').replace(' ', '').split(',') if x)
    campos.setdefault(o, set()).update(t)
    if not r.get(f'{NS}Only_Metadata_Needed__c'):
        fieldsets.setdefault(o, set()).update(
            x for x in (r.get(f'{NS}Fieldset_Name_List__c') or '').replace(' ', '').split(',') if x)
for r in named:
    soql = r.get(f'{NS}SOQL_Statement__c') or ''
    for o in re.findall(r'(?i)\bfrom\s+([A-Za-z0-9_]+)', soql):
        objetos.add(o)
        campos.setdefault(o, set()).update(tokens(soql))
for r in nft:
    o = r[f'{NS}Object_Api_Name__c']
    objetos.add(o)
    t = set()
    for k in ('Join_Field__c', 'Child_Join_Field__c', 'Where__c', 'Where_2__c', 'Where_3__c', 'Where_4__c'):
        t |= tokens(r.get(NS + k))
    campos.setdefault(o, set()).update(t)
# Los objetos que solo bajan por named fetch tree usan los field sets de su tracked object (aunque esté inactivo)
nft_objs = {r[f'{NS}Object_Api_Name__c'] for r in nft}
for r in inactivos:
    o = r[f'{NS}Object_Api_Name__c']
    if o in nft_objs:
        fieldsets.setdefault(o, set()).update(
            x for x in (r.get(f'{NS}Fieldset_Name_List__c') or '').replace(' ', '').split(',') if x)


def lista(items):
    return ','.join("'" + i.replace("'", '') + "'" for i in sorted(items))


cfg = [f"{o};{'|'.join(sorted(fieldsets.get(o, [])))};{'|'.join(sorted(campos.get(o, [])))}" for o in sorted(objetos)]
cls = f"""@isTest
private class GpvSyncAccessProbe_Test {{
    @isTest static void probe() {{
        User u = [SELECT Id FROM User WHERE Username = '{USER}'];
        List<String> cfg = new List<String>{{{lista(cfg)}}};
        Set<String> sin = new Set<String>();
        System.runAs(u) {{
            Map<String, Schema.SObjectType> g = Schema.getGlobalDescribe();
            for (String c : cfg) {{
                List<String> p = c.split(';', -1);
                Schema.SObjectType t = g.get(p[0].toLowerCase());
                if (t == null) continue;
                Schema.DescribeSObjectResult d = t.getDescribe();
                if (!d.isAccessible()) {{ sin.add('OBJ ' + p[0]); continue; }}
                Map<String, Schema.SObjectField> fm = d.fields.getMap();
                Map<String, Schema.FieldSet> fsm = d.fieldSets.getMap();
                Set<String> nombres = new Set<String>();
                if (String.isNotBlank(p[1])) for (String fs : p[1].split('\\\\|')) {{
                    Schema.FieldSet f = fsm.get(fs.toLowerCase());
                    if (f != null) for (Schema.FieldSetMember m : f.getFields()) nombres.add(m.getFieldPath());
                }}
                if (String.isNotBlank(p[2])) nombres.addAll(p[2].split('\\\\|'));
                for (String tk : nombres) {{
                    String fn = tk.contains('.') ? tk.substringBefore('.') : tk;
                    Schema.SObjectField f = fm.get(fn.toLowerCase());
                    if (f == null && tk.contains('.'))
                        f = fm.get((fn.endsWith('__r') ? fn.removeEnd('__r') + '__c' : fn + 'Id').toLowerCase());
                    if (f != null && !f.getDescribe().isAccessible()) sin.add(p[0] + '.' + f.getDescribe().getName());
                }}
            }}
        }}
        List<String> l = new List<String>(sin); l.sort();
        System.assert(false, 'N' + l.size() + ' ' + String.join(l, ','));
    }}
}}"""

with tempfile.TemporaryDirectory() as tmp:
    cdir = os.path.join(tmp, 'force-app', 'main', 'default', 'classes')
    os.makedirs(cdir)
    open(os.path.join(tmp, 'sfdx-project.json'), 'w').write(
        '{"packageDirectories":[{"path":"force-app","default":true}],"sourceApiVersion":"64.0"}')
    open(os.path.join(cdir, 'GpvSyncAccessProbe_Test.cls'), 'w').write(cls)
    open(os.path.join(cdir, 'GpvSyncAccessProbe_Test.cls-meta.xml'), 'w').write(
        '<?xml version="1.0" encoding="UTF-8"?><ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">'
        '<apiVersion>64.0</apiVersion><status>Active</status></ApexClass>')
    out = subprocess.run(['sf', 'project', 'deploy', 'start', '-o', ORG, '-d', 'force-app', '--dry-run',
                          '--test-level', 'RunSpecifiedTests', '--tests', 'GpvSyncAccessProbe_Test', '--json'],
                         capture_output=True, text=True, cwd=tmp).stdout
d = json.loads(out)
r = d.get('result', d)
fails = r.get('details', {}).get('runTestResult', {}).get('failures')
print(f'{len(objetos)} objetos revisados para {USER} ({APP})')
print(fails[0]['message'].replace('System.AssertException: Assertion Failed: ', '') if fails
      else json.dumps(r.get('details', {}).get('componentFailures') or d)[:2000])
