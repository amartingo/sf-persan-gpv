#!/usr/bin/env python3
"""Crea la action plan template "GPV Persan" (Retail, sobre Visit) con sus 3 tareas de tipo flow.

Re-ejecutable y sin Ids fijos (todo se resuelve por nombre):
  1. Template "GPV Persan" (ActionPlanType = Retail, TargetEntityType = Visit).
  2. Si no hay versión Final: usa (o crea) una versión Draft, le pone los 3 items
     RecordAction -> RecordAction.FlowDefinition = API name del flow, y la publica (Final).
     Una versión Final no se edita: para cambiar las tareas, crear una versión nueva (--nueva-version).
  3. Comparte la template (Read, Manual) con los usuarios del permission set móvil, porque
     quien crea el ActionPlan tiene que poder leerla o el plan sale sin tareas y sin error.

Los nombres de las tareas tienen que coincidir con los de la app móvil (myTaskKind en
DsLoVisitAssessmentTask_sf, BoCall.SaveAsync) y con GPV_VisitaPlanService.

Uso: python3 scripts/gpv/crear-plan-accion.py --org validpersan [--nueva-version]
"""
import argparse
import json
import subprocess
import sys
import uuid

P = argparse.ArgumentParser()
P.add_argument('--org', required=True)
P.add_argument('--nueva-version', action='store_true')
A = P.parse_args()

TEMPLATE = 'GPV Persan'
PS_MOVIL = 'GPV_CG_Offline_Mobile_Access'
TAREAS = [  # (nombre de la tarea, flow)
    ('Revisión', 'GPV_Tarea_Revision'),
    ('Notas', 'GPV_Tarea_Notas'),
    ('Foto incidencias', 'GPV_Tarea_Foto_Incidencias'),
]


def sf(args):
    r = subprocess.run(['sf'] + args + ['-o', A.org, '--json'], capture_output=True, text=True)
    d = json.loads(r.stdout)
    if d.get('status', 0) != 0:
        sys.exit(f"ERROR en sf {' '.join(args[:5])}: {d.get('message')}")
    return d['result']


def q(soql):
    return sf(['data', 'query', '-q', soql])['records']


def crear(obj, valores):
    v = ' '.join(f"{k}='{str(x).replace(chr(39), chr(92) + chr(39))}'" if not isinstance(x, bool) else f'{k}={str(x).lower()}'
                 for k, x in valores.items())
    return sf(['data', 'create', 'record', '-s', obj, '-v', v])['id']


def unico(nombre):
    base = ''.join(c if c.isalnum() else '_' for c in nombre.encode('ascii', 'ignore').decode())
    return f"{base}_{str(uuid.uuid4()).replace('-', '_')}"


tpl = q(f"SELECT Id FROM ActionPlanTemplate WHERE Name = '{TEMPLATE}'")
if tpl:
    tpl_id = tpl[0]['Id']
    print(f'Template existente: {tpl_id}')
else:
    tpl_id = crear('ActionPlanTemplate', {'Name': TEMPLATE, 'UniqueName': unico('GPV_Persan'),
                                          'ActionPlanType': 'Retail', 'TargetEntityType': 'Visit',
                                          'Description': 'Tareas de la visita GPV: Revisión, Notas y Foto incidencias'})
    print(f'Template creada: {tpl_id}')

versiones = q(f"SELECT Id, Status, Version FROM ActionPlanTemplateVersion WHERE ActionPlanTemplateId = '{tpl_id}' ORDER BY Version DESC")
final = [v for v in versiones if v['Status'] == 'Final']
if final and not A.nueva_version:
    ver_id = final[0]['Id']
    print(f'Versión Final existente: {ver_id} (v{final[0]["Version"]})')
else:
    draft = [v for v in versiones if v['Status'] == 'Draft']
    if draft:
        ver_id = draft[0]['Id']
    else:
        num = (versiones[0]['Version'] or 0) + 1 if versiones else 1
        ver_id = crear('ActionPlanTemplateVersion', {'Name': TEMPLATE, 'ActionPlanTemplateId': tpl_id,
                                                     'Version': num, 'Status': 'Draft'})
    print(f'Versión Draft: {ver_id}')
    existentes = {r['Name'] for r in q(f"SELECT Name FROM ActionPlanTemplateItem WHERE ActionPlanTemplateVersionId = '{ver_id}'")}
    for orden, (nombre, flow) in enumerate(TAREAS, start=1):
        if nombre in existentes:
            continue
        item = crear('ActionPlanTemplateItem', {'Name': nombre, 'ActionPlanTemplateVersionId': ver_id,
                                                'ItemEntityType': 'RecordAction', 'IsRequired': False,
                                                'IsActive': True, 'DisplayOrder': orden, 'UniqueName': unico(nombre)})
        crear('ActionPlanTemplateItemValue', {'Name': nombre, 'ActionPlanTemplateItemId': item,
                                              'ItemEntityFieldName': 'RecordAction.FlowDefinition',
                                              'ValueLiteral': flow, 'IsActive': True})
        print(f'  + tarea {nombre} -> {flow}')
    sf(['data', 'update', 'record', '-s', 'ActionPlanTemplateVersion', '-i', ver_id, '-v', 'Status=Final'])
    print('Versión publicada (Final)')

usuarios = [r['AssigneeId'] for r in q(f"SELECT AssigneeId FROM PermissionSetAssignment WHERE PermissionSet.Name = '{PS_MOVIL}'")]
compartidos = {r['UserOrGroupId'] for r in q(f"SELECT UserOrGroupId FROM ActionPlanTemplateShare WHERE ParentId = '{tpl_id}'")}
for u in usuarios:
    if u not in compartidos:
        crear('ActionPlanTemplateShare', {'ParentId': tpl_id, 'UserOrGroupId': u, 'AccessLevel': 'Read', 'RowCause': 'Manual'})
        print(f'  compartida con {u}')
for u in usuarios:
    acc = q(f"SELECT RecordId, HasReadAccess FROM UserRecordAccess WHERE UserId = '{u}' AND RecordId = '{tpl_id}'")
    print(f'Acceso de lectura de {u}: {acc[0]["HasReadAccess"] if acc else "?"}')
