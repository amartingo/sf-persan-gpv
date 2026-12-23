# Runbook: configuración de CG Cloud en `validpersan`

Registro de lo configurado para la app offline de CG (GPV Persan), en orden, con cómo revertir cada paso. Ver también `docs/analisis-requisitos-gpv.md` y `docs/lecciones-cg-offline.md`.

## 1. Paquetes (21/12/2026)

| Paquete | Antes | Después | Origen |
|---|---|---|---|
| Consumer Goods Cloud Mobile Sync (`cgc_sync`) | 262.1 | 264.3 | Enlace genérico oficial `sf-industries.my.salesforce-sites.com/cgcloudsync` → `04tg8000000XizxAAC` |
| Consumer Goods Cloud (`cgcloud`) | 262.3 | 264.6 | Enlace genérico oficial `sf-industries.my.salesforce-sites.com/cgcloud` → `04tg8000000btS9` |

Orden: Mobile Sync primero, después CG Cloud. Instalación por CLI (`sf package install --upgrade-type Mixed`). Una actualización de paquete gestionado no se puede revertir.

## 2. Metadatos desplegados

| Componente | Qué hace | Reversión |
|---|---|---|
| GlobalValueSet `cgcloud__Sales_Org` | Añade el valor `OVPE - España` | Copia original en la carpeta de reversión de la sesión; quitar el valor |
| PermissionSet `GPV_CG_Offline_Setup` | View Setup + View Roles (sin ello la app da U0000) | Quitar asignación y borrar el PS |
| PermissionSet `GPV_CG_Offline_Mobile_Access` | Record type `Visit.cgcloud__Default` visible; lectura de `Account.Fax` y `Contact.Description` | Ídem |

Todos con `retrieve` previo, `--dry-run` y despliegue. Fuentes en `force-app/main/default/`.

## 3. Sales Org y usuario móvil `cgoffline@persan.com`

- Sales Org `OVPE` (`Name` debe ser el código de 4 caracteres, lo exige una regla del paquete): idioma 1 `es`, idioma 2 `en`, EUR, km/kg/l.
- Usuario: `cgcloud__Sales_Org__c` y `cgcloud__Mobility_Sales_Org__c` = `OVPE`. Idioma, moneda y zona horaria sin cambios (`en_US`, EUR, Europe/Paris).
- `cgcloud__Sales_Organization_User__c` (OVPE ↔ usuario) y `cgcloud__User_Setting__c` del usuario.
- PSL `LightningRetailExecutionStarterPsl`.
- PS: `cgc_sync__Sync_User`, `cgcloud__CGCloud_Retail_Sales_User`, `cgcloud__Consumer_Goods_Cloud_Package_User`, `GPV_CG_Offline_Setup`, `GPV_CG_Offline_Mobile_Access`.
- Custom permission de rol efectivo: solo `CGCloud_Sales_User` (comprobado).
- Admin de la CLI: `cgc_sync__Sync_Admin`, `cgcloud__Consumer_Goods_Cloud_Package_Admin`, `cgcloud__CGCloud_Retail_Business_Admin`.

## 4. Datos base del paquete

Cargados con `scripts/cg/load-cg-repository.mjs` desde el recurso estático `cgcloud__RetailRepositoryData` (descomprimido en local). Siempre simulación antes de `--apply`. Los objetos destino estaban vacíos (salvo `System_Setting__c`, que tenía `JWT_Expiration_Time`), así que se revierte vaciándolos.

| Bloque | Objeto | Registros | Notas |
|---|---|---|---|
| 24 | `cgc_sync__Sync_Mobile_App_Domain__c` | 1.479 | |
| 25 | `cgc_sync__Sync_Mobile_App_PL_Config__c` | 10 | |
| 26 | `cgc_sync__Sync_Mobile_App_PL_Map__c` | 184 | |
| 27 | `cgc_sync__Sync_Mobile_App_PL_Map_Ext__c` | 1.612 | Después del 26 (lookups) |
| 28 | `cgc_sync__Sync_Config__c` | 1 | **TquilaONE**, `Custom_User_Field` + `$User.cgcloud__Mobility_Sales_Org__c` |
| 29 | `cgc_sync__Sync_Named_Query__c` | 47 | |
| 30 | `cgc_sync__Sync_Named_Fetch_Tree_Nodes__c` | 80 | |
| 31 | `cgc_sync__Sync_Tracked_Object_Config__c` | 162 | Columna "Upload Issue Management" no existe en 264 (ignorada) |
| 2 | `cgcloud__Trigger_Setting__c` | 33 | Todos `Deactivate = false` |
| 6 | `cgcloud__Custom_Permission_User_Role_Mapping__c` | 12 | |
| 12–14 | `cgcloud__System_Number__c` / `_Segment__c` | 3 + 9 | De `0001` a `OVPE` (copia local de los CSV). Ver orden abajo |
| 18 | `cgcloud__System_Setting__c` | 29 | `Default_Currency = EUR`; `Default_Visit_Template` vacío |

**Orden de los números de sistema** (el lookup al número de reserva exige que esté activo):
1. `FallbackNumber` inactivo → sus 3 segmentos → activar.
2. `OrderEntry` e `Invoice` inactivos → sus 6 segmentos → activar.

**No cargado a propósito:** Sales Orgs de demo, plantillas de demo (visita, cliente, producto, pedido…), resto de bloques.

### Después de la carga
- Client app: `cgc_sync__Sync_Client_App_Profile_Mapping__c` "GPV cgoffline" con `Client_App_ID = TquilaONE`, `Client_App_Profile = TquilaONE`, `Mapped_Record_Id` = Id del usuario. El usuario va en `Mapped_Record_Id`, no en `SetupOwnerId`.
- Batch `cgc_sync.PicklistAttributesMappingBatch` ejecutado sin errores.

## 5. Pendiente de revisar

- System Settings con valor del paquete sin confirmar: `Default_Distance_Unit = Miles` y `First_Day_Of_Week = 1`. Comprobar en la app y ajustar.
- Filtro de Product2 en TquilaONE mantiene `OR cgcloud__Sales_Org__c = null`: ningún producto tiene plantilla CG todavía. Revisar cuando la tengan.
- Clave de Google Maps (`Clb_Google_Map_Provider_License`): la pega el usuario en la org.

## 6. Decisión: plantilla de visita única

Requisito: el GPV tiene **una sola plantilla de visita**, la misma siempre, se cree la visita sin conexión o con conexión, sin poder elegir otra.

Diseño previsto (pendiente de la definición de la plantilla y sus tareas):
- Una única `cgcloud__Visit_Template__c` activa para `OVPE`.
- Por defecto en `Sales_Organization_User`, `User_Setting` y el System Setting `Default_Visit_Template`.
- **Móvil:** en el Modeler, asignar la plantilla en `Call::CreateNewCallProcess` (se llama desde 5 procesos, lección 3.4) y ocultar el selector.
- **Online:** flow before save en Visit que fija la plantilla (leída de la Custom Metadata del proyecto) y regla de validación que impide otra.
- **Riesgo conocido (lección 2.9):** en ordenador, iniciar una visita con plantilla da "You can't start a template-based visit". Las visitas se ejecutan en la app móvil; en ordenador solo se crean o consultan. Confirmar con Persan.
