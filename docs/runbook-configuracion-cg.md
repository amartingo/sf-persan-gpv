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

## 7. Modelo de datos GPV (23/12/2026)

Desplegado con `retrieve` previo de lo existente, `--dry-run` y despliegue. Fuentes en `force-app/main/default/`.

| Componente | Detalle |
|---|---|
| `Account.Fecha_Ultima_Visita__c` / `Fecha_Visita_Anterior__c` | Date. Las mantiene el flow `GPV_Visita_Inicio` |
| `Account.Tarifa__c` | Lookup a Pricebook2: pricebook de la tienda (uno por tienda) |
| `PricebookEntry.Precio_Visita__c` (etiqueta "Precio") / `Fecha_Ultima_Comprobacion__c` | Los mantiene el flow `GPV_Revision_Actualiza_Tarifa` |
| `Visit.Notas__c` | Texto largo (tarea Notas) |
| Objeto `Revision_Producto__c` | Un registro por producto revisado y visita: surtido, precio, facing, rotura, promoción, detalle, fecha y foto. Lookups a Visita (`Visita__c`), Tienda (`Cuenta__c`), Producto (`Producto__c`) y Pricebook (`Pricebook__c`) + `PricebookEntryId__c` (Id del PricebookEntry, texto 18, external id). Renombrados el 23/12 desde `Tarifa__c` / `Entrada_Tarifa_Id__c` (ver 14). **Salesforce no admite lookups a PricebookEntry** ni ficheros en PricebookEntry: por eso la foto va en la revisión |
| Custom Metadata `GPV_Config__mdt` (registro `Default`) | Visitas consecutivas = 2, % variación de precio y email de alertas (por definir), plantilla = "GPV Persan" |
| PS `GPV_CG_Offline_Mobile_Access` | Ampliado con los campos y el objeto GPV (usuario móvil) |
| PS `GPV_Admin_Datos` | Campos y objeto GPV para admin y cargas (asignado al usuario de la CLI) |
| RecordType `cgcloud__Account_Template__c.cgcloud__Customer` | Añadido `OVPE` a los valores permitidos de Sales Org (sin ello no se puede crear una plantilla de cliente de OVPE) |

### Flows

| Flow | Tipo | Qué hace |
|---|---|---|
| `GPV_Visita_Plantilla_Unica` | Before save, Visit | Toda visita CG lleva la plantilla de `GPV_Config.Default`. Corrige en lugar de rechazar, para no bloquear subidas del móvil |
| `GPV_Visita_Inicio` | After save, Visit | Al pasar a InProgress/Completed (o llegar así en un alta offline): `Fecha_Visita_Anterior__c` ← última, `Fecha_Ultima_Visita__c` ← fecha de inicio. Solo si la fecha es posterior. **Ruta de fallo**: si la cuenta no se puede actualizar, la visita se guarda igual |
| `GPV_Revision_Actualiza_Tarifa` | After save, Revisión | Copia precio y fecha al PricebookEntry; no pisa una comprobación más reciente |
| `Productos_comprueba_estado_productos` (del cliente) | After save, Product2 | **Modificado con aprobación**: ya no se ejecuta en productos de competencia (`cgcloud__Competitive_Product__c = true`). Copia original en la carpeta de reversión de la sesión y en el historial de git |

### Riesgos del cliente en Account (detectados)

- `AccountTrigger` → `VS_CLS_SapSyncHandler`: con la cuenta en estado SAP **Pending**, un usuario no administrador no puede actualizarla. Los campos GPV no están en `ACCOUNT_TRACKED`, así que no cambian el estado SAP.
- Regla `Validacion_Prefijo`: el teléfono debe empezar por "+" (también al actualizar).
- Por eso el móvil **no sube cambios de Account**: el filtro "No comprobados última visita" se calcula en el móvil con las fechas sincronizadas, y la cuenta la actualiza el servidor con ruta de fallo.

## 8. Plantilla de visita única

- `cgcloud__Visit_Template__c` "GPV Persan" (OVPE, activa, Call/Sales, sin POS ni promociones, máx. 20 fotos, rol `CGCloud_Sales_User`).
- Por defecto en `Sales_Organization_User` y `User_Setting` del usuario y en el System Setting `Default_Visit_Template`.

## 9. Datos de prueba

`scripts/gpv/crear-datos-prueba.py --org validpersan` (re-ejecutable; todo con "GPV TEST" en el nombre o descripción):
- Plantilla de cliente "GPV Tienda" (OVPE).
- Cadena "GPV TEST Cadena Supermercados Sur" + 3 tiendas hijas (Los Remedios, Nervión, Triana) con Account Extension, Account Manager = `cgoffline@persan.com`, RetailStore y coordenadas.
- Un pricebook por tienda con 12 productos reales (10 con EAN-13, 2 sin EAN) y fechas de comprobación variadas.
- Visitas planificadas hoy y mañana por tienda; en Los Remedios, una visita completada anterior con 3 revisiones.
- Las cuentas nacen con `Status__c = New` (estado SAP del cliente).

## 10. Recordatorios para cuando hablemos de productos

> **Productos nuevos creados desde la visita (competencia):** se dan de alta como Product2 con `cgcloud__Competitive_Product__c = true`, entrada en la tarifa estándar (la crea el flow del cliente `PricebookEntry_Crea_materiales_en_el_Standard`, a 0 €) y entrada en el pricebook de la tienda. Están **excluidos** del flow `Productos_comprueba_estado_productos`; si se quita esa exclusión, nacerán inactivos y no bajarán al móvil. Pendiente también: envío a SAP (REQ-002) y email a Marketing (REQ-022).

## 11. Sincronización GPV (23/12/2026)

Aplicado con `scripts/gpv/configurar-sync.py --org validpersan --backup-dir <carpeta>` (re-ejecutable; simulación con `--dry-run`; guarda JSON de cada registro modificado con el alias de la org en el nombre).

| Pieza | Valor |
|---|---|
| Named query `GPV_TarifasTiendas` | `Select Tarifa__c from Account where Id in ::RelevantAccounts:: and Tarifa__c != null` |
| Named query `StoresOfRelevantAccounts` | `Select Id from RetailStore where AccountId in ::RelevantAccounts::` |
| Tracked `Pricebook2` (nuevo) | `Id IN ::GPV_TarifasTiendas::` |
| Tracked `PricebookEntry` (nuevo) | `Pricebook2Id IN ::GPV_TarifasTiendas::` |
| Tracked `Revision_Producto__c` (nuevo) | `Cuenta__c IN ::RelevantAccounts:: AND Fecha_Comprobacion__c = LAST_N_DAYS:120` |
| Tracked `Product2` | Field sets `cgcloud__mobilityrelevant,GPV_Movil` (Where sin cambios, con `OR Sales_Org = null`) |
| Tracked `Visit` | Field sets `cgcloud__MobilityRelevant,GPV_Movil` |
| Tracked `RetailStore` | `ID in ::StoresVisited:: OR ID in ::StoresOfRelevantAccounts::` (antes solo `StoresVisited`) |
| Field set `Product2.GPV_Movil` | Name, Description, EAN__c, SAP_Product_Id__c, IsActive, cgcloud__Competitive_Product__c |
| Field set `Visit.GPV_Movil` | Notas__c |
| Picklist | Dominio `DomGpvDetalleComprobacion` + mapeo `Revision_Producto__c.Detalle_Comprobacion__c` con `Has_Empty_Item = true`. Batch `PicklistAttributesMappingBatch` relanzado sin errores |

- Account, PricebookEntry, Pricebook2 y Revisión no tienen lista de field sets: sincronizan los campos con FLS del usuario (como Account en TquilaONE).
- Fotos: la app usa las tablas locales `SF_File` / `SF_FileLink` (adjuntos estándar, enlazados por `ParentId`). Los tracked objects de ficheros (`ContentVersion`…) son solo de metadatos. Foto de incidencias → visita; foto de producto → Revisión de producto. **Sin confirmar en dispositivo.**
- Pendiente tras subir el paquete de la app: **Force Client Metadata Update** y sincronizar el móvil antes de probar (sin eso no hay tablas ni columnas nuevas y no sale error).

## 12. App móvil GPV (Modeler) — versión 1 (23/12/2026; sustituida por la v3/v4, ver 14)

Workspace: `mobile/gpv-app` (contracts 264.0002.00, plugin `@ind-rcg/modeler-sfdx-cli-plugin` 264.1045.0). Compila en Linux (`sf modeler workspace build -p mobile/gpv-app`).

### Qué ve el GPV

Una visita con la plantilla **"GPV Persan"** abre una navegación con 4 pestañas:

| Pestaña | Tipo | Qué hace |
|---|---|---|
| **Revisión** (por defecto) | A medida (`Gpv::MyRevisionTabProcess`) | Lista de los productos del pricebook de la tienda (`Account.Tarifa__c`) con precio y fecha de última comprobación; buscador (nombre/EAN); menú: **Iniciar visita** (si está planificada), **Escanear producto**, **Nuevo producto**, filtro **No comprobados última visita** / Ver todos. Sin visita iniciada no deja revisar productos |
| Notas | Estándar (`Call::NotesTabProcess`) | Notas de la visita en `Visit.cgcloud__Note__c` (estándar CG; muestra también las de visitas anteriores). `Visit.Notas__c` queda sin uso |
| Foto incidencias | Estándar (`Call::AttachmentTabProcess`) | Fotos de la visita (adjuntos estándar) |
| Resumen | Estándar (`Call::CompleteTabProcess`) | Cerrar la visita |

- **Ficha de producto** (`Gpv::MyRevisionProductoProcess`): ¿surtido?, precio, ¿facing?, ¿rotura?, promoción, detalle de comprobación (picklist) y foto. Crea la `Revision_Producto__c` de esta visita (o edita la existente), **precargada con la revisión anterior** de ese producto. La foto usa la captura estándar (`Call::CapturePictureProcess`) enlazada a la revisión (`jDTPKey`); la revisión se guarda antes de la foto para que el padre suba primero.
- **Escanear**: escáner nativo; valida el dígito de control (EAN-8/12/13/14). Si el EAN es erróneo avisa; si está en la tarifa de la tienda abre su ficha; si no, abre el alta de producto con el EAN.
- **Nuevo producto** (`Gpv::MyNuevoProductoProcess`): nombre, precio y EAN. Guarda en el mismo envío Product2 (competencia, activo) → PricebookEntry en la tarifa de la tienda → revisión "Comprobado".
- **Filtro "No comprobados última visita"**: fecha efectiva de comprobación (la más reciente entre `PricebookEntry.Fecha_Ultima_Comprobacion__c` y las revisiones locales) anterior a la fecha de la visita anterior (`Account.Fecha_Ultima_Visita__c`, o `Fecha_Visita_Anterior__c` si la última ya es hoy). Los nunca comprobados también salen. Se calcula en el móvil: no sube cambios de Account.
- **Alta de visita**: el campo de plantilla está bloqueado; se rellena con la plantilla por defecto del usuario ("GPV Persan").

### Contratos

| Tipo | Ficheros |
|---|---|
| Nuevos (módulo `src/Gpv`) | DS `DsLoMyGpvRevisionProductos` (programado), `DsBoMyGpvRevisionProducto`, `DsBoMyGpvNuevoProducto`, `DsBoMyGpvEntradaTarifa`, `DsBoMyGpvTienda`; BO/LO homónimos con su lógica en `Mv2/`; procesos y UIs `Gpv_MyRevisionTab`, `Gpv_MyRevisionProducto`, `Gpv_MyNuevoProducto` |
| Estándar modificados (copia en `mobile/gpv-app/.orig_backup/*.gpv-*`) | `Call_LoadCallProcess` y `Call_NavigationProcess` (decisión por `luCallMeta.id = "GPV Persan"` → navegación GPV; el resto de plantillas sigue el estándar), `Call_CreateNewWizardUI` (plantilla bloqueada), `SharedWebData/Domains.xml` (dominio `DomGpvDetalleComprobacion`), locales `en`/`es` y `Global Labels` (etiquetas `Gpv*`) |

- Regla del Modeler: todo contrato propio lleva **My** (`BoMy…`, `LoMy…`, `DsBoMy…`, `Gpv::My…Process`).
- La SQL de la lista se probó contra una base SQLite de prueba con los mismos campos (pendientes, precio, fechas).

### Publicación

| Paso | Resultado |
|---|---|
| `build` + `package` | `appl/build/deployment.zip` 4.168.186 bytes |
| Subida (página `cgc_sync__DeploymentMobilityPackage_New`, automatizada con Playwright y la sesión de la CLI) | `SMADP-000000` "GPV Persan v1": *Validation completed successfully*; fichero guardado del mismo tamaño |
| Asignación (API, `Assignment_to_User`, publicación ya pasada) | `SMADPA-000000` → `cgoffline@persan.com`, estado **Published** (sustituido por v2, ver 13) |
| Force Client Metadata Update (página `…_ForceMetadata`) | Ejecutado. Aún no hay dispositivos registrados: la primera sincronización baja todo |

Red del entorno cloud ampliada para la subida: `persan--valid.sandbox.file.force.com`, `persan--valid--cgc-sync.sandbox.vf.force.com`, `persan--valid.sandbox.lightning.force.com`.

**Revertir**: reasignar un paquete anterior con publicación más reciente o revocar `SMADP-000000`; contratos estándar desde `.orig_backup/`.

### Prueba en el dispositivo

Ver la sección 14 (v4: ficha de ejecución de visita con el action plan). La navegación por pestañas de esta versión ya no se usa.

## 13. Revisión previa a la prueba en dispositivo (23/12/2026)

Comprobaciones en servidor de riesgos que solo saldrían en el móvil (lecciones del proyecto anterior):

| Riesgo | Hallazgo | Acción |
|---|---|---|
| Visibilidad (Account, Visit y Revision_Producto__c son **privados**) | `cgoffline` no veía ninguna tienda, visita ni revisión de prueba (todo era del admin) | Batch estándar `cgcloud.EffectiveAccountManagerSyncBatch`: los Account Managers pasan a **Account Teams** (rol AccountManager, edición) → el GPV ve solo sus tiendas (REQ-001). **En producción hay que programarlo.** Visitas de prueba compartidas con `VisitShare` (Visit no permite pasar la propiedad: `TRANSFER_REQUIRES_READ`); revisiones de prueba con propietario el GPV. Todo en `scripts/gpv/crear-datos-prueba.py` |
| Permiso de usuario **RunCGCloudSyncPackage** | Primer sync en dispositivo (23/12): `U1004 User denied authorization` / *User does not have UserPermission runCGCloudSyncPackage*. Lo da la PSL `LightningRetailExecutionStarterPsl` (el usuario ya la tiene) | Añadido `RunCGCloudSyncPackage` al PS `GPV_CG_Offline_Mobile_Access` |
| Permiso de objeto **Visit** | Ningún PS del paquete CG da el objeto Visit (solo sus campos); el perfil tampoco | PS `GPV_CG_Offline_Mobile_Access`: Visit (leer/crear/editar), RetailStore y Account (leer). PSL `IndustriesVisitPsl` asignada al usuario |
| Record type de visitas creadas en el móvil (lección p. 78) | El perfil no da record types de Visit (predeterminado Master); la app no enviaba RecordTypeId | `RecordTypeId` en el field set `Visit.GPV_Movil`; `BoCall.SaveAsync` (copia en `.orig_backup/BoCall.SaveAsync.bl.js.gpv-recordtype`) envía `Visit.Default` (leído de la tabla local con `LoMyGpvRecordType`) **solo en altas**. CG lo pasa luego a Editable / Read_Only |
| `VisitorId` / `Responsible` (lección p. 85) | El ordenador rellena VisitorId; la agenda del móvil usa Responsible | Flow `GPV_Visita_Plantilla_Unica` rellena el que falte (o el propietario) |
| Alcance de descarga | Las visitas con plantilla bajan por `RelevantCallsForManagedCustomers` (cliente gestionado + `Distribution_Relevant__c = true`, por defecto) | Las 7 visitas de prueba cumplen |
| Alta de producto | Prueba con Apex anónimo + rollback: Product2 de competencia **sigue activo** (exclusión del flow OK), entrada estándar a 0 € EUR automática, PBE en tarifa y revisión → `Precio_Visita__c`/fecha actualizados | Sin cambios. Product2 se crea con record type Master (como los 445 existentes) |
| Iniciar visita con plantilla **desde API/ordenador** | Error del paquete: "You can't start a template-based visit…" (lección 2.9) | Las visitas se inician en el móvil. **Sin confirmar** que la subida del móvil no choque con esta validación |
| Fotos | Tracked objects de ficheros inactivos (solo metadatos) en la configuración base; las fotos de visita son estándar | Sin cambios. **Sin confirmar** en dispositivo |

### Versión 2 del paquete

| Paso | Resultado |
|---|---|
| Paquete | `SMADP-000001` "GPV Persan v2" (4.168.655 bytes), *Validation completed successfully* |
| Asignación | `cgoffline@persan.com`, Published (publicación posterior a v1) |
| Force Client Metadata Update | Ejecutado |

### Pendiente / limitaciones conocidas

- Diferencias con el mockup: navegación por pestañas en lugar de pantalla de tareas con progreso "X de N"; "Iniciar visita" en el menú de la pestaña Revisión; Notas en el campo estándar `cgcloud__Note__c` (`Visit.Notas__c` sin uso).
- Tras recargar la visita, el contador de fotos de la ficha de producto puede no contar fotos anteriores (la lista de adjuntos de la visita solo carga las enlazadas a la visita).
- Las fotos de producto también aparecen en la pestaña Foto incidencias mientras la visita está abierta.
- El usuario de pruebas tiene idioma `en_US`: textos estándar en inglés y etiquetas GPV en inglés. Para verlo en español, poner su idioma en `es`.
- La subida y el Force Metadata se automatizaron con Playwright (headless) usando la sesión de la CLI. Red ampliada a los dominios file/vf/lightning de la sandbox.

### Primer sync en dispositivo (23/12/2026)

| Error | Causa | Solución |
|---|---|---|
| `U1004` en "Downloading App Content" | Faltaba el permiso de usuario `RunCGCloudSyncPackage` | Añadido al PS `GPV_CG_Offline_Mobile_Access` |
| `U2005` en "Downloading Data"; en el log, `INVALID_TYPE ... 'Visit' / 'cgcloud__Account_Manager__c' is not supported` (named queries `StoresVisited`, `ManagedAccountForUser`) | Tener una PSL **no basta**: los objetos que dependen de una licencia (Visit, RetailStore, AssessmentTask, RetailVisitKpi, TimeSlot…) solo se activan con el **PS estándar** de la licencia. Los PS de CG no dan permiso de objeto en 21 hijos de Account y similares (Account_Extension, Account_Manager, Visit_Job, POS…), aunque sí su FLS | Asignados al usuario los PS estándar `LightningRetailExecutionStarterPsl` e `IndustriesVisit`. En `GPV_CG_Offline_Mobile_Access`: lectura de los 21 objetos, más sus dependencias (Assortment, Order_Template, Promotion), y alta y edición en Visit_Job, POS, Asset_Audit y Account_Task. FLS de lectura en 13 campos de los field sets sincronizados (Event.Type, Task.Type, Location.Location…). Después, Force Client Metadata Update |

| `DOWNLOAD_DESCRIPTOR_FAILED` HTTP 500: "User does not have view permission on: OperatingHoursId field. On Object: Account" (named query `RelevantAccountOperatingHours`) | El servidor de sync comprueba la FLS de los campos de las named queries, no solo la de los field sets | FLS de lectura de `Account.OperatingHoursId` |

**Comprobación sin dispositivo:** `python3 scripts/gpv/comprobar-acceso-sync.py [usuario] [client_app]`. Usar antes de cada primer sync de un usuario nuevo y en producción. con una clase de test con `System.runAs(usuario móvil)`, ejecutada solo como `deploy --dry-run` y `RunSpecifiedTests` (no se guarda en la org), se recorren todos los objetos de los tracked objects activos y de las named queries (describe `isAccessible`), y también los campos de sus field sets y custom index. Resultado final: 0 objetos y 0 campos sin acceso.

### Primer uso en dispositivo: "missing data" al abrir visitas (23/12/2026)

| Síntoma | Causa | Solución |
|---|---|---|
| Al abrir cualquier visita: "The selected visit cannot be opened or edited due to missing data. Would you like to request the data?" y la app se cuelga al pedirlos. En el log: `FW_EXCEPTION` "No working day for date calculation found! Set date to MinDate (1700-01-01)!" | `Sales_Organization_User__c` del usuario (`SOU-0000`) **sin ningún día laborable**. Sin días laborables, la app no calcula el rango de fechas y no descarga los datos de las visitas (named fetch trees) | Marcados de lunes a viernes y horario 08:00–18:00 (`Work_Begins/Ends__c`, texto). Copia previa en el scratchpad |
| Al crear una visita, la tienda no sale en el buscador de clientes | Mismo origen: las fechas de referencia quedan en 1700 y el filtro de vigencia del Account Manager no devuelve nada | Igual que arriba |
| `FW_EXCEPTION` "00000495 Picklist repository not initialized properly. No toggle values loaded." | El repositorio de picklists (`Sync_Mobile_App_PL_Repo__c`) solo existía para las Business Areas de ejemplo 0000–0003. El batch lo genera desde `Sync_Mobile_App_PL_Map_Ext__c`, que viene de los datos de ejemplo del paquete con esas cuatro | Valor `OVPE` añadido a la GVS `cgc_sync__Business_Area` (en el repo). 394 extensiones copiadas de la 0000 con `Business_Area = OVPE` (texto inglés en idiomas 1 y 2; el español queda pendiente de traducir). Batch `PicklistAttributesMappingBatch` relanzado: 905 valores para OVPE. Force Client Metadata Update. Para revertir: borrar las extensiones y valores de repo con `Business_Area = OVPE` |
| `FW_EXCEPTION` "universalHESABatch ... no such column: Task.RecordTypeId" | Consulta estándar de notificaciones de usuario. Task tiene record types en la org, pero el tracked object de Task no descarga `RecordTypeId` | No bloquea. Pendiente de revisar si se quieren las notificaciones |
| Sigue el "missing data" al abrir visitas | Las descargas bajo demanda de la visita (named fetch trees; al abrir una visita, la app pide `NFT_Account_Receivable`, entre otros) usan objetos sin acceso: `cgcloud__Account_Receivable__c`, `cgcloud__Listing_Classification__c` y `cgcloud__Listing_Module__c` | Lectura en `GPV_CG_Offline_Mobile_Access`. `comprobar-acceso-sync.py` revisa ahora también los named fetch trees (165 objetos, `N0`) |
| En "New Visit" no aparece el campo de cliente | Plantilla "GPV Persan" con `cgcloud__Company_Required__c = Not required`: la app oculta el cliente | `Company_Required__c = Mandatory`. Copia previa en el scratchpad |

## 14. Action plan "GPV Persan" en la ficha de ejecución de visita (v3, 23/12/2026)

Mismo modelo que el proyecto de UK (`traspaso-action-plan-visitas-movil.md`), hecho desde cero: la visita GPV va **sin visit template** (camino Retail Execution) y sus tareas son un **action plan**. En el móvil se abre en la ficha de ejecución de visita (Retail Store Cockpit: cliente, detalle de la visita, botón estándar de iniciar/terminar y tarjeta Tasks).

### Servidor

| Pieza | Detalle |
|---|---|
| Flows de tarea (screen, entrada `visitId`) | `GPV_Tarea_Revision` (tarifa de la tienda con precio y última comprobación), `GPV_Tarea_Notas` (edita `cgcloud__Note__c`), `GPV_Tarea_Foto_Incidencias` (sube ficheros a la visita). Al terminar el flow, la tarea queda completada |
| Action plan template | "GPV Persan" (Retail, Visit), versión 1 Final con 3 items RecordAction → `RecordAction.FlowDefinition` = API name del flow: **Revisión**, **Notas**, **Foto incidencias**. Script re-ejecutable `scripts/gpv/crear-plan-accion.py` (sin Ids fijos; comparte la template con los usuarios del PS móvil). Los nombres de las tareas tienen que coincidir con la app y con el Apex |
| Licencias | Para crear templates/planes Retail hace falta la PSL **ActionPlansPsl** + PS `ActionPlans` (asignados al admin de la CLI y al usuario móvil) y la PSL/PS `LightningRetailExecutionStarterPsl` |
| Flow `GPV_Visita_Plantilla_Unica` (before save) | Para visitas CG de usuarios con el PS `GPV_CG_Offline_Mobile_Access`: **quita la visit template** y rellena VisitorId/Responsible. Before-save para ir antes del trigger del paquete (con template no se puede iniciar como Retail) |
| `GPV_Visit` (after insert) + `GPV_VisitaPlanService` (Queueable) | Crea el plan con la última versión Final de `GPV_Config__mdt.Plantilla_Plan_Accion__c` (vacío = apagado). Idempotente; no toca visitas con otro plan Retail (la template "Prueba" del cliente); tareas con propietario = visitante (AssessmentTask es privada); reintenta 3 veces y deja el job en Failed si no lo consigue |
| `GPV_AssessmentTask` (after insert) | Enlaza las tareas creadas en el móvil con las del plan: conserva la del móvil (con lo hecho sin conexión), le copia `TaskDefinitionId`/`SequenceNumber` y borra la del plan |
| Tests | `GPV_VisitaPlanService_Test` (SeeAllData, runAs usuario móvil): 4/4, 85 % de la clase y 100 % de los triggers |
| Visitas de prueba | Las 6 planificadas migradas: sin template, plan con 3 tareas del usuario móvil. La completada del 10/12 se deja como estaba |

### Móvil (paquete `SMADP-000003` "GPV Persan v4", asignado y publicado; Force Client Metadata Update)

`SMADP-000002` (v3) llevaba una versión anterior del enrutado; la v4 añade además las notas como texto largo (`DomLongText`).

| Cambio | Ficheros |
|---|---|
| Your Day, agenda y contador muestran las visitas sin template (se resuelven contra la plantilla "GPV Persan" en el JOIN) | `DsLoAgendaOverview_sf`, `DsLuCallCountByDate_sf` |
| Al abrir una visita GPV (sin template, o creada en el móvil con "GPV Persan") va a `Visit::LoadVisitProcess` → Retail Store Cockpit | `Gpv::MyAbrirVisitaProcess` + `LuMyGpvVisitaRetail`; llamado desde `Application_Cockpit` y `Call_Agenda` |
| Tarjeta Tasks: se ven las RecordAction y cada una abre su pantalla según `myTaskKind` (calculado en SQL por nombre) | `DsLoVisitAssessmentTask_sf`, `LiVisitAssessmentTask`, `Visit_RetailStoreCockpit` |
| Revisión / Notas / Foto incidencias: pasan la tarea a InProgress al abrirla y a Completed con "Completar tarea" / "Guardar y completar". Fotos con la captura estándar de Retail Execution (`Visit::CapturePictureProcess`, padre = revisión o visita) | `Gpv::MyRevisionTabProcess`, `Gpv::MyNotasProcess`, `Gpv::MyFotoIncidenciasProcess`, `BoMyGpvTarea`, `BoMyGpvVisitaNota` |
| Alta en el móvil: VisitorId = usuario, PlaceId = RetailStore del cliente, RecordTypeId explícito y las 3 tareas en la misma transacción detrás de la visita | `BoCall.SaveAsync`, `LoMyGpvRetailStore` |
| Corregido: el parámetro de texto de `DsLoMyGpvRecordType` iba sin `convertForDBParam` | |
| `Call_LoadCall` y `Call_Navigation` vuelven al original (las visitas GPV ya no pasan por ahí) | `.orig_backup/*.gpv-v2` |

Copias de los contratos estándar modificados en `mobile/gpv-app/.orig_backup/*.gpv-plan`.

### Comprobaciones hechas sin dispositivo
- Validación y build del workspace; SQL nuevo (agenda, enrutado, `myTaskKind`) probado en SQLite, incluidas visitas con template vacía, `' '` y nula.
- Como usuario móvil (test con `runAs` + `AccessLevel.USER_MODE`, solo dry-run): todos los campos que sube la app (Visit, AssessmentTask, Revision_Producto__c, Product2, PricebookEntry, ContentVersion) se pueden crear/editar; una visita creada con la plantilla del alta e **iniciada o completada sin conexión** con sus 3 tareas se inserta bien (el flow quita la template antes del trigger de CG); en una visita existente se puede iniciar, escribir notas y completar tareas.
- `comprobar-acceso-sync.py`: `N0`.

### Prueba en el dispositivo
1. **Borrar los datos de la app** (no basta con forzar el cierre) e iniciar sesión con `cgoffline@persan.com`; sincronizar.
2. Your Day → visita de hoy de una tienda "GPV TEST" → se abre la **ficha de ejecución de visita**: cliente, detalle de la visita y Tasks (Revisión, Notas, Foto incidencias).
3. Botón **Iniciar visita** (arriba a la derecha). Antes de iniciar, las tareas no se abren (aviso estándar).
4. Revisión: lista de la tarifa, filtro, escanear, nuevo producto, ficha de producto con foto; **Completar tarea**. Notas: **Guardar y completar**. Foto incidencias: hacer/ver fotos, **Completar tarea**. Cada tarea pasa a En curso / Completada.
5. **Terminar visita**.
6. Crear una visita nueva (sale el cliente) y repetir 3–5 **sin conexión**; sincronizar al final.
7. En la org: visita sin template con su plan y una sola tarea de cada tipo (las del móvil, enlazadas al flow), estados de las tareas, notas, revisiones, PricebookEntry (precio/fecha), ficheros de la visita y de las revisiones. `cgc_sync__Sync_Mobile_App_Log__c` sin `UPLOAD_ERROR`.

### Pendiente / sin confirmar en dispositivo
- Nada del móvil se ha probado todavía en dispositivo.
- Fotos en v4: solo cámara y máximo 5 por registro padre (límite fijo de `LoRetailVisitKPIAttachment.ValidateImageCount`).

### v5 (`SMADP-000004` "GPV Persan v5", asignada y publicada; Force Client Metadata Update)

**Fotos**: `Gpv::MyFotosProcess` — cámara o galería ("Hacer foto" / "Subir foto") enlazada a la revisión o a la visita, **sin límite** (mismo guardado que `LoRetailVisitKPIAttachment.addPicture`, sin su validación de 5). Método propio `myObtenerFoto` en `BoImageHelper` (`Facade.getPictureAsync` / `getPictureFromLibraryAsync`). Copia del contrato estándar: `.orig_backup/BoImageHelper.businessobject.xml.gpv-fotos`.

**Errores de la prueba de la v4 corregidos**

| Síntoma | Causa | Arreglo |
|---|---|---|
| Menú ⋮ de la Revisión: recuadro gris vacío que no hace nada | Los elementos ocultos del menú (`directlyVisible="false"`) con visibilidad por función no se pintan | Sin menús ocultos: filtro como botón visible "No comprobados / Ver todos"; "Ver fotos" visible en Foto incidencias |
| Nuevo producto / escanear sin rellenar nada crea un producto vacío (0,00 €, sin nombre) que falla al subir y se queda en el móvil | La app **vuelve a guardar los objetos del proceso al salir de la pantalla**, aunque no se pulse Guardar | `beforeSaveAsync` solo guarda si el usuario confirmó (`myConfirmar` al pulsar Guardar o hacer foto) y hay cambios; si no, descarta el alta. Nuevo producto exige nombre y precio > 0 |
| "Leche Álvaro" dos veces en la lista del móvil | Ese mismo guardado al salir repetía la cadena Product2 → PricebookEntry → Revisión (el objeto seguía como NEW); la segunda PricebookEntry falla en el servidor (duplicada) | Tras guardar, el objeto pasa a PERSISTED y el guardado al salir no lo repite. En la org solo hay un producto; las dos entradas de la imagen son la de la tarifa de la tienda y la del Standard Price Book que crea el flow de la org (esperado) |

Lección: en el Modeler, **todo BO propio debe protegerse del guardado automático al salir del proceso** (confirmación explícita + PERSISTED tras guardar).

**Renombrado de campos de `Revision_Producto__c`** (Metadata API `rename`: conserva datos e Ids; Salesforce actualiza solo el flow y los permission sets)

| Antes | Ahora (API / etiqueta) |
|---|---|
| `Entrada_Tarifa_Id__c` "Id entrada de tarifa" | `PricebookEntryId__c` "PricebookEntryId" |
| `Tarifa__c` "Tarifa" (lookup Pricebook2) | `Pricebook__c` "Pricebook" (relación `Pricebook__r`) |

Actualizados: field files del repo, flow `GPV_Revision_Actualiza_Tarifa` (probado con rollback: la revisión sigue actualizando el precio y la fecha del PricebookEntry), permission sets, `Custom_Index_List__c` del tracked object, `configurar-sync.py`, `crear-datos-prueba.py` y los datasources del móvil. `Account.Tarifa__c` no cambia. Copia previa (metadatos + 9 revisiones en JSON) en el scratchpad.

**En el móvil hay que borrar los datos de la app** antes de la v5: cambian columnas de la base local y quedan en cola los productos vacíos de la prueba de la v4, que fallan en cada sincronización.

### v6 (`SMADP-000005` "GPV Persan v6", asignada y publicada; Force Client Metadata Update)

Prueba de la v5 correcta. Cambios visuales:

| Pantalla | Quitado | Fichero (copia en `.orig_backup/*.gpv-tarjetas`) |
|---|---|---|
| Your Day | Tarjetas Guidance (mapa y "Show Tour"; evita que pida la clave de Google Maps), CRM Analytics, Quick Access, Notifications, Customer Tasks Today, Tasks Due Today y Overdue Customers. Quedan Summary, Visitas, Reporting y Activities | `Application_CockpitUI` |
| Ficha de ejecución de visita | Tarjeta Order History (no hay pedidos) | `Visit_RetailStoreCockpitUI` |

Al iniciar sesión la app sigue consultando la clave de Google Maps y, si no hay, deja "Not able to fetch Google API Key" en el log (no se muestra al usuario). La agenda conserva sus vistas con mapa.
