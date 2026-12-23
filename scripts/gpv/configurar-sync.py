#!/usr/bin/env python3
"""Configura la sincronización TquilaONE para la app GPV (CG offline).

Re-ejecutable: crea lo que falta y actualiza lo que difiere. Antes de modificar
un registro existente guarda su valor anterior en un JSON (--backup-dir), con
el alias de la org en el nombre, para poder revertir.

Uso:
    python3 scripts/gpv/configurar-sync.py --org validpersan --backup-dir <carpeta> [--dry-run]

Qué hace:
  Named queries
    - GPV_TarifasTiendas: pricebooks (Account.Tarifa__c) de las cuentas relevantes.
    - StoresOfRelevantAccounts: tiendas de las cuentas relevantes (para crear visitas offline
      con PlaceId = RetailStore, lección 2.6).
  Tracked objects nuevos
    - Pricebook2, PricebookEntry (solo las tarifas de las tiendas) y Revision_Producto__c
      (revisiones de las tiendas relevantes de los últimos 120 días).
  Tracked objects existentes
    - Product2 y Visit: añade el field set GPV_Movil.
    - RetailStore: Where con StoresOfRelevantAccounts.
  Picklists
    - Dominio DomGpvDetalleComprobacion y mapeo de Revision_Producto__c.Detalle_Comprobacion__c
      con Has_Empty_Item = true (lección p. 79).
Después hay que relanzar el batch de picklists y, con el paquete de la app subido,
hacer Force Client Metadata Update.
"""
import argparse
import datetime as dt
import json
import os
import subprocess
import sys

P = argparse.ArgumentParser()
P.add_argument('--org', required=True)
P.add_argument('--backup-dir', required=True)
P.add_argument('--dry-run', action='store_true')
A = P.parse_args()
os.makedirs(A.backup_dir, exist_ok=True)
STAMP = dt.datetime.now().strftime('%Y%m%d-%H%M%S')
NS = 'cgc_sync__'
CLIENT_APP = 'TquilaONE'


def sf(args):
    r = subprocess.run(['sf'] + args + ['-o', A.org, '--json'], capture_output=True, text=True)
    d = json.loads(r.stdout)
    if d.get('status', 0) != 0:
        sys.exit(f"ERROR en sf {' '.join(args[:4])}: {d.get('message')} {json.dumps(d.get('data'))[:400]}")
    return d['result']


def q(soql):
    return sf(['data', 'query', '-q', soql])['records']


def esc(v):
    return str(v).replace("'", "\\'")


def values(d):
    out = []
    for k, v in d.items():
        if isinstance(v, bool):
            v = 'true' if v else 'false'
        out.append(f"{k}='{esc(v)}'")
    return ' '.join(out)


def backup(obj, rec):
    f = os.path.join(A.backup_dir, f'{A.org}_{STAMP}_{obj}_{rec["Id"]}.json')
    with open(f, 'w', encoding='utf-8') as fh:
        json.dump(rec, fh, ensure_ascii=False, indent=2)


def upsert(obj, where, data, label, key_fields):
    recs = q(f"SELECT Id, {', '.join(key_fields)} FROM {obj} WHERE {where}")
    if not recs:
        if A.dry_run:
            print(f'  [simulación] + {label}')
            return
        rid = sf(['data', 'create', 'record', '-s', obj, '-v', values(data)])['id']
        print(f'  + {label} ({rid})')
        return
    rec = recs[0]
    diff = {k: v for k, v in data.items() if k in key_fields and rec.get(k) != v}
    if not diff:
        print(f'  = {label} (sin cambios)')
        return
    if A.dry_run:
        print(f'  [simulación] ~ {label}: {diff}')
        return
    backup(obj, rec)
    sf(['data', 'update', 'record', '-s', obj, '-i', rec['Id'], '-v', values(diff)])
    print(f'  ~ {label}: {list(diff)}')


print('Named queries')
NQ = {
    'GPV_TarifasTiendas': 'Select Tarifa__c from Account where Id in ::RelevantAccounts:: and Tarifa__c != null',
    'StoresOfRelevantAccounts': 'Select Id from RetailStore where AccountId in ::RelevantAccounts::',
}
for name, soql in NQ.items():
    upsert(f'{NS}Sync_Named_Query__c', f"{NS}Bindable_Name__c='{name}'", {
        'Name': name, f'{NS}Bindable_Name__c': name, f'{NS}SOQL_Statement__c': soql, f'{NS}Type__c': 'Distribution'},
        name, [f'{NS}SOQL_Statement__c', f'{NS}Type__c'])

print('Tracked objects nuevos')
BASE = {f'{NS}Active__c': True, f'{NS}ClientApp_ID__c': CLIENT_APP, f'{NS}Displayable__c': True,
        f'{NS}Enable_Enhanced_Delta_Sync__c': True, f'{NS}Max_Records_Before_Full_Sync__c': 1000,
        f'{NS}Sync_Record_Weight__c': 1, f'{NS}Upload_Mode__c': 'Classic'}
NUEVOS = {
    'Pricebook2': ('Id IN ::GPV_TarifasTiendas::', 'Id,IsDeleted,Name'),
    'PricebookEntry': ('Pricebook2Id IN ::GPV_TarifasTiendas::', 'Id,IsDeleted,Pricebook2Id,Product2Id'),
    'Revision_Producto__c': ('Cuenta__c IN ::RelevantAccounts:: AND Fecha_Comprobacion__c = LAST_N_DAYS:120',
                             'Id,IsDeleted,Visita__c,Cuenta__c,Producto__c,Entrada_Tarifa_Id__c'),
}
KEYS = [f'{NS}Where__c', f'{NS}Custom_Index_List__c', f'{NS}Active__c']
for obj, (where, idx) in NUEVOS.items():
    upsert(f'{NS}Sync_Tracked_Object_Config__c',
           f"{NS}Object_Api_Name__c='{obj}' AND {NS}ClientApp_ID__c='{CLIENT_APP}'",
           {'Name': f'{obj} {CLIENT_APP}_GPV', f'{NS}Object_Api_Name__c': obj, f'{NS}Where__c': where,
            f'{NS}Custom_Index_List__c': idx, **BASE}, obj, KEYS)

print('Tracked objects existentes')
for obj in ('Product2', 'Visit'):
    recs = q(f"SELECT Id, {NS}Fieldset_Name_List__c FROM {NS}Sync_Tracked_Object_Config__c "
             f"WHERE {NS}Object_Api_Name__c='{obj}' AND {NS}ClientApp_ID__c='{CLIENT_APP}'")
    if not recs:
        sys.exit(f'No existe el tracked object {obj} de {CLIENT_APP}')
    cur = recs[0].get(f'{NS}Fieldset_Name_List__c') or ''
    items = [x.strip() for x in cur.split(',') if x.strip()]
    if 'GPV_Movil' not in items:
        items.append('GPV_Movil')
    upsert(f'{NS}Sync_Tracked_Object_Config__c', f"Id='{recs[0]['Id']}'",
           {f'{NS}Fieldset_Name_List__c': ','.join(items)}, f'{obj}: field set GPV_Movil',
           [f'{NS}Fieldset_Name_List__c'])
upsert(f'{NS}Sync_Tracked_Object_Config__c',
       f"{NS}Object_Api_Name__c='RetailStore' AND {NS}ClientApp_ID__c='{CLIENT_APP}'",
       {f'{NS}Where__c': 'ID in ::StoresVisited:: OR ID in ::StoresOfRelevantAccounts::'},
       'RetailStore: Where con StoresOfRelevantAccounts', [f'{NS}Where__c'])

print('Picklists')
DOM = 'DomGpvDetalleComprobacion'
if not q(f"SELECT Id FROM {NS}Sync_Mobile_App_Domain__c WHERE Name='{DOM}'"):
    if A.dry_run:
        print(f'  [simulación] + dominio {DOM}')
    else:
        sf(['data', 'create', 'record', '-s', f'{NS}Sync_Mobile_App_Domain__c', '-v', values({'Name': DOM})])
        print(f'  + dominio {DOM}')
else:
    print(f'  = dominio {DOM} (sin cambios)')
upsert(f'{NS}Sync_Mobile_App_PL_Map__c',
       f"{NS}Object__c='Revision_Producto__c' AND {NS}Field__c='Detalle_Comprobacion__c'",
       {f'{NS}Object__c': 'Revision_Producto__c', f'{NS}Field__c': 'Detalle_Comprobacion__c',
        f'{NS}Mobile_App_Domain__c': DOM, f'{NS}HasChildren__c': True, f'{NS}Has_Empty_Item__c': True},
       'Mapeo Revision_Producto__c.Detalle_Comprobacion__c',
       [f'{NS}Mobile_App_Domain__c', f'{NS}HasChildren__c', f'{NS}Has_Empty_Item__c'])
print('Simulación terminada: no se ha escrito nada.' if A.dry_run else 'Hecho. Relanza el batch de picklists.')
