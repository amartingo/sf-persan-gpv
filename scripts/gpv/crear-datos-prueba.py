#!/usr/bin/env python3
"""Crea los datos de prueba de la app GPV (CG offline) en la org indicada.

Todo lo que crea lleva "GPV TEST" en el nombre (o en la descripción) para poder
localizarlo y borrarlo. Resuelve usuario, plantillas, record types y productos
por nombre: no hay Ids fijos. Es re-ejecutable: si un registro ya existe (por
nombre), lo reutiliza en lugar de crearlo otra vez.

Uso:
    python3 scripts/gpv/crear-datos-prueba.py --org validpersan [--usuario cgoffline@persan.com] [--hoy 2026-12-23]

Crea:
  - Plantilla de cliente CG "GPV Tienda" (Sales Org OVPE).
  - Cadena (cuenta padre) + 3 tiendas (cuentas hijas) con plantilla, dirección,
    coordenadas, Account Extension, Account Manager = usuario móvil y RetailStore.
  - Un pricebook por tienda con ~12 productos reales (los que tienen EAN-13 y
    dos sin EAN), con precio de visita y fechas de última comprobación variadas.
  - Visitas planificadas hoy y mañana por tienda y, en la tienda 1, una visita
    completada el día de la "visita anterior" con 3 revisiones de producto
    (prueba los flows GPV del servidor). Visit y Revision_Producto__c son privados:
    las visitas se comparten con el usuario móvil (VisitShare) y las revisiones son suyas.
  - Visitas sin visit template (flow GPV_Visita_Plantilla_Unica) y con el action plan
    "GPV Persan" (Revisión, Notas, Foto incidencias), que pone el trigger GPV_Visit; al final
    se llama a GPV_VisitaPlanService.apply para las abiertas por si alguna quedó sin plan.
  - Lanza cgcloud.EffectiveAccountManagerSyncBatch: los Account Managers pasan al
    equipo de cuenta y el usuario móvil ve sus tiendas (Account es privado).
"""
import argparse
import datetime as dt
import json
import subprocess
import sys

P = argparse.ArgumentParser()
P.add_argument('--org', required=True)
P.add_argument('--usuario', default='cgoffline@persan.com')
P.add_argument('--hoy', default=dt.date.today().isoformat())
A = P.parse_args()
HOY = dt.date.fromisoformat(A.hoy)
MARCA = 'GPV TEST'


def sf(args):
    r = subprocess.run(['sf'] + args + ['-o', A.org, '--json'], capture_output=True, text=True)
    try:
        d = json.loads(r.stdout)
    except json.JSONDecodeError:
        sys.exit(f'Respuesta no JSON de sf {args[:3]}: {r.stdout[:300]} {r.stderr[:300]}')
    if d.get('status', 0) != 0:
        sys.exit(f"ERROR en sf {' '.join(args[:4])}: {d.get('message')} {json.dumps(d.get('data'))[:400]}")
    return d['result']


def q(soql):
    return sf(['data', 'query', '-q', soql])['records']


def one(soql):
    r = q(soql)
    return r[0] if r else None


def esc(v):
    return str(v).replace("'", "\\'")


def values(d):
    out = []
    for k, v in d.items():
        if v is None:
            continue
        if isinstance(v, bool):
            v = 'true' if v else 'false'
        out.append(f"{k}='{esc(v)}'")
    return ' '.join(out)


def create(obj, d):
    return sf(['data', 'create', 'record', '-s', obj, '-v', values(d)])['id']


def update(obj, rid, d):
    sf(['data', 'update', 'record', '-s', obj, '-i', rid, '-v', values(d)])


def get_or_create(obj, where, d, label):
    r = one(f'SELECT Id FROM {obj} WHERE {where} LIMIT 1')
    if r:
        print(f'  = {label} (ya existía)')
        return r['Id']
    rid = create(obj, d)
    print(f'  + {label}')
    return rid


def rt(sobject, dev):
    r = one(f"SELECT Id FROM RecordType WHERE SobjectType='{sobject}' AND DeveloperName='{dev}'")
    if not r:
        sys.exit(f'No existe el record type {sobject}.{dev}')
    return r['Id']


print('Resolviendo referencias...')
user = one(f"SELECT Id FROM User WHERE Username='{A.usuario}'") or sys.exit('Usuario no encontrado')
UID = user['Id']
so = one("SELECT Id FROM cgcloud__Sales_Organization__c WHERE Name='OVPE'") or sys.exit('Sales Org OVPE no encontrada')
RT_ACC = rt('Account', 'Customer')
RT_TPL = one("SELECT Id FROM RecordType WHERE SobjectType='cgcloud__Account_Template__c' AND DeveloperName='Customer'")['Id']
RT_VISIT = rt('Visit', 'Default')
STD_PB = one('SELECT Id FROM Pricebook2 WHERE IsStandard=true')['Id']

print('Plantilla de cliente')
TPL = get_or_create('cgcloud__Account_Template__c', "Name='GPV Tienda' AND cgcloud__Sales_Org__c='OVPE'", {
    'Name': 'GPV Tienda', 'RecordTypeId': RT_TPL, 'cgcloud__Active__c': True, 'cgcloud__Sales_Org__c': 'OVPE',
    'cgcloud__Description_Language_1__c': 'Tienda GPV', 'cgcloud__Description_Language_2__c': 'GPV store',
    'CurrencyIsoCode': 'EUR'}, 'Plantilla GPV Tienda')

VALID_FROM, VALID_THRU = '2026-01-01', '2099-12-31'


def cuenta(nombre, extid, telefono, calle, ciudad, cp, lat, lon, parent=None):
    aid = get_or_create('Account', f"Name='{esc(nombre)}'", {
        'Name': nombre, 'RecordTypeId': RT_ACC, 'Phone': telefono, 'cgcloud__Account_Template__c': TPL,
        'ParentId': parent, 'ShippingStreet': calle, 'ShippingCity': ciudad, 'ShippingPostalCode': cp,
        'ShippingCountry': 'España', 'ShippingLatitude': lat, 'ShippingLongitude': lon,
        'cgcloud__ExternalId__c': extid, 'CurrencyIsoCode': 'EUR'}, f'Cuenta {nombre}')
    get_or_create('cgcloud__Account_Extension__c', f"cgcloud__Account__c='{aid}'", {
        'cgcloud__Account__c': aid, 'cgcloud__Sales_Organization__c': so['Id'],
        'cgcloud__Customer_Role_Valid_From__c': VALID_FROM, 'cgcloud__Customer_Role_Valid_Thru__c': VALID_THRU,
        'cgcloud__Store_Role_Valid_From__c': VALID_FROM if parent else None,
        'cgcloud__Store_Role_Valid_Thru__c': VALID_THRU if parent else None,
        'CurrencyIsoCode': 'EUR'}, f'  Account Extension de {nombre}')
    get_or_create('cgcloud__Account_Manager__c', f"cgcloud__Account__c='{aid}' AND cgcloud__User__c='{UID}'", {
        'cgcloud__Account__c': aid, 'cgcloud__User__c': UID, 'cgcloud__Active__c': True, 'cgcloud__Main__c': True,
        'cgcloud__Management_Type__c': 'Sales', 'cgcloud__Valid_From__c': VALID_FROM,
        'cgcloud__Valid_Thru__c': VALID_THRU}, f'  Account Manager de {nombre}')
    return aid


print('Cadena y tiendas')
CADENA = cuenta(f'{MARCA} Cadena Supermercados Sur', 'GPVTEST-CADENA', '+34954000000',
                'Calle Rioja 1', 'Sevilla', '41001', 37.3891, -5.9845)
TIENDAS = [
    ('Supermercado Los Remedios', 'GPVTEST-T1', '+34954000001', 'Av. de República Argentina 24', 'Sevilla', '41011', 37.3772, -6.0010),
    ('Supermercado Nervión', 'GPVTEST-T2', '+34954000002', 'Av. Eduardo Dato 30', 'Sevilla', '41005', 37.3833, -5.9737),
    ('Supermercado Triana', 'GPVTEST-T3', '+34954000003', 'Calle San Jacinto 40', 'Sevilla', '41010', 37.3843, -6.0045),
]

print('Productos para las tarifas')
prods = q("SELECT Id, Name, Description, EAN__c FROM Product2 WHERE IsActive=true AND EAN__c != null ORDER BY Name")
ean13 = [p for p in prods if len((p['EAN__c'] or '').strip()) == 13][:10]
sin_ean = q("SELECT Id, Name, Description, EAN__c FROM Product2 WHERE IsActive=true AND EAN__c = null ORDER BY Name LIMIT 2")
PRODUCTOS = ean13 + sin_ean
if len(PRODUCTOS) < 6:
    sys.exit('Pocos productos activos con EAN-13: revisar datos de Product2')
std = {r['Product2Id']: r['UnitPrice'] for r in q(
    "SELECT Product2Id, UnitPrice FROM PricebookEntry WHERE Pricebook2.IsStandard=true AND Product2Id IN ('" +
    "','".join(p['Id'] for p in PRODUCTOS) + "')")}
missing = [p['Name'] for p in PRODUCTOS if p['Id'] not in std]
if missing:
    sys.exit(f'Productos sin entrada en la tarifa estándar: {missing}')
print(f'  {len(ean13)} con EAN-13 y {len(sin_ean)} sin EAN')

ANT = (HOY - dt.timedelta(days=13)).isoformat()      # visita anterior
ANT2 = (HOY - dt.timedelta(days=35)).isoformat()     # la de antes
fechas_ciclo = [ANT, ANT, ANT2, None, ANT, ANT2, ANT, None, ANT, ANT2, ANT, ANT]

for i, (nombre, extid, tel, calle, ciudad, cp, lat, lon) in enumerate(TIENDAS, start=1):
    print(f'Tienda {i}: {nombre}')
    nombre_full = f'{MARCA} {nombre}'
    aid = cuenta(nombre_full, extid, tel, calle, ciudad, cp, lat, lon, parent=CADENA)
    store = get_or_create('RetailStore', f"AccountId='{aid}'", {
        'Name': nombre_full, 'AccountId': aid, 'StoreType': 'Regular Store'}, f'  RetailStore {nombre}')
    pb = get_or_create('Pricebook2', f"Name='{esc(MARCA)} Tarifa {esc(nombre)}'", {
        'Name': f'{MARCA} Tarifa {nombre}', 'IsActive': True,
        'Description': f'GPVTEST: tarifa de prueba de la tienda {nombre}'}, f'  Pricebook {nombre}')
    update('Account', aid, {'Tarifa__c': pb})
    for j, p in enumerate(PRODUCTOS):
        precio = round(float(std[p['Id']] or 0) or (0.99 + j * 0.45), 2)
        f = fechas_ciclo[(j + i) % len(fechas_ciclo)]
        get_or_create('PricebookEntry', f"Pricebook2Id='{pb}' AND Product2Id='{p['Id']}'", {
            'Pricebook2Id': pb, 'Product2Id': p['Id'], 'UnitPrice': precio, 'IsActive': True,
            'UseStandardPrice': False, 'Precio_Visita__c': precio if f else None,
            'Fecha_Ultima_Comprobacion__c': f, 'CurrencyIsoCode': 'EUR'},
            f"    PBE {p['Description'] or p['Name']}")
    # fechas de visita en la cuenta (la tienda 1 las recibe del flow con la visita completada)
    if i != 1:
        update('Account', aid, {'Fecha_Ultima_Visita__c': ANT, 'Fecha_Visita_Anterior__c': ANT2})

    def visita(dia, hora, estado='Planned', inicio=None):
        start = f'{dia}T{hora:02d}:00:00Z'
        end = f'{dia}T{hora + 1:02d}:00:00Z'
        return get_or_create('Visit', f"AccountId='{aid}' AND PlannedVisitStartTime={start}", {
            'AccountId': aid, 'PlaceId': store, 'VisitorId': UID, 'cgcloud__Responsible__c': UID,
            'RecordTypeId': RT_VISIT, 'PlannedVisitStartTime': start, 'PlannedVisitEndTime': end,
            'Status': estado, 'ActualVisitStartTime': inicio,
            'InstructionDescription': f'GPVTEST visita de prueba {nombre}'}, f'  Visita {dia} {estado}')

    visita(HOY.isoformat(), 7 + i)
    visita((HOY + dt.timedelta(days=1)).isoformat(), 7 + i)
    if i == 1:
        vprev = visita(ANT, 8, 'Completed', f'{ANT}T08:05:00Z')
        pbes = q(f"SELECT Id, Product2Id, UnitPrice FROM PricebookEntry WHERE Pricebook2Id='{pb}' ORDER BY Product2.Name LIMIT 3")
        for k, e in enumerate(pbes):
            get_or_create('Revision_Producto__c', f"Visita__c='{vprev}' AND PricebookEntryId__c='{e['Id']}'", {
                'OwnerId': UID, 'Visita__c': vprev, 'Cuenta__c': aid, 'Producto__c': e['Product2Id'], 'Pricebook__c': pb,
                'PricebookEntryId__c': e['Id'], 'Tiene_Surtido__c': True, 'Facing__c': k != 1,
                'Rotura_Stock__c': k == 1, 'Precio__c': round(float(e['UnitPrice']) + 0.10, 2),
                'Promocion_Vigente__c': '3x2' if k == 2 else None,
                'Detalle_Comprobacion__c': ['Comprobado', 'No_comprobado_falta_stock', 'Con_cambios'][k],
                'Fecha_Comprobacion__c': ANT}, f'    Revisión {k + 1} de la visita anterior')

print('Acceso del usuario móvil a visitas y revisiones de prueba (Visit y Revision_Producto__c son privados)')
# Visitas creadas por el admin: compartidas con el usuario móvil (Visit no admite pasarle la propiedad:
# TRANSFER_REQUIRES_READ). Las que crea el GPV en el móvil ya son suyas.
for r in q(f"SELECT Id FROM Visit WHERE Account.Name LIKE '{MARCA}%'"):
    if not q(f"SELECT Id FROM VisitShare WHERE ParentId='{r['Id']}' AND UserOrGroupId='{UID}' AND RowCause='Manual'"):
        create('VisitShare', {'ParentId': r['Id'], 'UserOrGroupId': UID, 'AccessLevel': 'Edit', 'RowCause': 'Manual'})
        print(f'  + VisitShare {r["Id"]}')
for r in q(f"SELECT Id FROM Revision_Producto__c WHERE Cuenta__r.Name LIKE '{MARCA}%' AND OwnerId != '{UID}'"):
    update('Revision_Producto__c', r['Id'], {'OwnerId': UID})
    print(f'  ~ Revision_Producto__c {r["Id"]} -> propietario usuario móvil')
import tempfile, os
print('Action plan GPV en las visitas abiertas (idempotente)')
with tempfile.NamedTemporaryFile('w', suffix='.apex', delete=False) as fh:
    fh.write("Set<Id> ids = new Map<Id, Visit>([SELECT Id FROM Visit WHERE Account.Name LIKE '" + MARCA + "%' "
             "AND Status IN ('Planned','InProgress')]).keySet(); "
             "System.debug('GPV pendientes=' + GPV_VisitaPlanService.apply(ids));")
sf(['apex', 'run', '-f', fh.name]); os.unlink(fh.name)
print('Sincronización de Account Managers -> equipos de cuenta (visibilidad de tiendas)')
with tempfile.NamedTemporaryFile('w', suffix='.apex', delete=False) as fh:
    fh.write('Database.executeBatch(new cgcloud.EffectiveAccountManagerSyncBatch());')
sf(['apex', 'run', '-f', fh.name]); os.unlink(fh.name)
print('Hecho.')
