# Lecciones aprendidas: app móvil offline de Consumer Goods Cloud

Lecciones de un proyecto de demo de la app offline de Salesforce Consumer Goods Cloud, pensadas para reutilizarlas en otro proyecto de Consumer Goods con otro cliente.

- **Versiones usadas:** paquetes `cgcloud` 264.3 (CG Cloud) y `cgc_sync` 264.1 (Mobile Sync), workspace del Modeler 264 (Winter '27).
- **Entornos:** dos sandboxes. Una de desarrollo propia y otra compartida del cliente, con datos reales y otros equipos trabajando en ella.
- **Fuente:** el runbook del proyecto. Las referencias "(p. N)" son el número de problema de su tabla de problemas.

Convenciones:
- Los mensajes de error van entre comillas tal como salieron.
- `<alias>`, `<usuario>`, `<Obj>` son marcadores que hay que sustituir.
- Lo que no se llegó a confirmar se marca como **sin confirmar**.
- No hay credenciales, tokens, URLs de autenticación ni datos de personas.

---

## 1. Acceso y autenticación

### 1.1 Cómo se conectó a la org

- **CLI.** El lanzador propio `sf22.cmd` ejecuta el `sf` de npm con Node 22. El `sf` del instalador no podía instalar plugins y el de npm fallaba con Node 20 (undici) (p. 1).
- **Login.** `sf22.cmd org login web -a <alias>`. Lo hace siempre una persona en el navegador; el asistente nunca maneja contraseñas ni claves.
- **Abrir páginas con la sesión de la CLI:** `sf22.cmd org open -o <alias> -p "lightning/o/<Objeto>/list"`.
- **Llamadas REST desde Git Bash.** Exportar `MSYS_NO_PATHCONV=1`. Sin esa variable, Bash convierte `/services/...` en una ruta de Windows y la respuesta es "NOT_FOUND" (p. 2).
- **`&` en la URL.** No usarlo con `sf api request rest` a través de un lanzador `.cmd`: el `.cmd` corta la URL y la llamada falla sin avisar (p. 47). Para eso, mejor scripts Node.
- **Simulador del Modeler:**
  - Necesita una External Client App con callback a `localhost:3000` y CORS.
  - En `config.json` hay que usar el dominio My Domain (`*.my.salesforce.com`). Con el login genérico de sandbox da "invalid_client_id".

### 1.2 Errores de arranque de la app y permisos o licencias que faltaban

| Síntoma / error | Causa | Solución |
|---|---|---|
| "U1004" al descargar (p. 4) | Falta el permiso `runCGCloudSyncPackage` | Asignar la PSL `LightningRetailExecutionStarterPsl` |
| "U0000"; `clientappmapper` 422 "clientAppId null" (p. 5) | Sync Config con estrategia `Default_IOU` y sin mapping | `Business_Area_Resolution_Strategy__c = Custom_User_Field` con `$User.cgcloud__Mobility_Sales_Org__c`, y el usuario con `Mobility_Sales_Org` relleno |
| 403 en `/query`; la app se queda en "Downloading App Content" (p. 6) | El perfil no tiene **API Enabled** | Perfil con API Enabled. No usar los perfiles vacíos `CGCloud_User_Profile_Standard` / `CGCloud_Basic_Sync_Admin_Profile` para el usuario móvil |
| "There was a fatal error during initialization (Code: U0000)" con login correcto (p. 66) | No queda ningún rastro en el servidor. Antes de llamar a ningún servicio, la app consulta `ApexClass` con el usuario, y el usuario no tenía **View Setup** | Permission set propio con **View Setup + View Roles** (View Roles es dependencia obligatoria), asignado solo al usuario móvil. Confirmado: después la app llamó a `clientappmapper`, `metadata`, `batchsoql`… sin errores |
| El móvil abre el cockpit de **Tours** sin visitas (p. 11) | El perfil da todos los custom permissions `CGCloud_*` y la app prioriza `TourUser` | Dejar solo `CGCloud_Sales_User` (script de role mapping) y **forzar cierre** de la app, porque el rol se calcula al arrancar |
| "No Sales_Organization_User__c record found for user!" en cada sincronización (p. 45) | Falta el registro `cgcloud__User_Setting__c` del usuario | Crear `User_Setting__c`. Sin él tampoco funciona la descarga previa de datos de visitas: los datos se descargan cada vez que se entra en una (p. 53) |
| "no such column: Account.Fax" y "Facade.getObjectAsync failed"; ficha del cliente vacía (p. 49) | Un datasource estándar lee `Account.Fax`. Sin FLS, la columna no existe en la base local y **la consulta entera falla** | Lectura de `Account.Fax` y `Contact.Description` en un PS de FLS extra, y después **Force Client Metadata Update** |
| Campo recién desplegado que "no existe" por API (p. 38) | El usuario que ejecuta los scripts no tiene FLS | Asignar el PS del campo también al admin de la CLI |
| Promoción: "You do not have the required permission…" (p. 25) | El record type `Promotion` exige licencia de TPM | Usar `SellablePromotion` |
| Móvil: "You don't have any tasks for the visit", aunque en ordenador sí salen (p. 68) | `AssessmentTask` es **Private**. Las tareas creadas por API con el admin son del admin | `OwnerId` de tareas y planes = usuario móvil |
| "Record Type ID: this ID value isn't valid for the user: 012000000000000AAA" al subir una visita nueva (p. 78) | El usuario no tenía visible ningún record type de Visit, y el móvil manda Master de forma explícita | Ver 3.6 |
| Planes de acción creados por el usuario móvil **sin tareas**, sin dar error (p. 81) | El usuario que crea la visita no puede leer la **action plan template** (`UserRecordAccess.HasReadAccess = false`). Salesforce crea el ActionPlan, pero no sus items | Compartir la template (Read, Manual) con cada usuario que vaya a recibir planes |
| "FIELD_CUSTOM_VALIDATION_EXCEPTION" al crear el usuario móvil por API (p. 60) | Reglas de validación de User del cliente: aprovisionamiento desde el directorio corporativo, dominio, Federation ID… | **No saltarse las reglas.** El usuario lo crea o lo cede la org. Las reglas no bloquearon la *actualización* del usuario |

| (Persan) "U2005" en "Downloading Data": `'Visit' / 'cgcloud__Account_Manager__c' is not supported`; después, "no view permission on OperatingHoursId" | Una PSL asignada **no** activa los objetos: hace falta el PS estándar de la licencia. Los PS de CG no dan permiso de objeto en sus hijos de Account. El servidor comprueba la FLS de los campos de las named queries | Asignar los PS estándar `LightningRetailExecutionStarterPsl` e `IndustriesVisit`; objetos y FLS que falten en un PS propio. **Antes del primer sync**, ejecutar `scripts/gpv/comprobar-acceso-sync.py` (runAs + dry-run): tiene que dar `N0` |

| (Persan) "cannot be opened ... due to missing data" en todas las visitas; el buscador de clientes de la visita nueva sale vacío; log "No working day for date calculation found!" | `Sales_Organization_User__c` sin días laborables | Marcar `Works_On_*` (L-V) y `Work_Begins/Ends__c` al crear el usuario de la Sales Org |
| (Persan) "Picklist repository not initialized properly. No toggle values loaded." | Sales Org nueva (no 0000–0003): el batch de picklists solo genera repositorio para las Business Areas que tienen `Sync_Mobile_App_PL_Map_Ext__c`, y el paquete solo trae las de ejemplo | Añadir la Sales Org a la GVS `cgc_sync__Business_Area`, copiar las extensiones de la 0000 con la nueva Business Area (textos en el orden de idiomas de la Sales Org) y relanzar el batch |

| (Persan) Altas vacías y registros duplicados creados desde pantallas propias | La app **vuelve a guardar los objetos del proceso al salir de la pantalla** (sin pulsar Guardar), y el objeto sigue como NEW tras `saveTrackedObject` | En el `beforeSaveAsync` de cada BO propio: guardar solo si el usuario confirmó (flag puesto por el proceso al pulsar Guardar) y hay cambios; tras guardar, `setObjectStatus(STATE.PERSISTED)` |
| (Persan) Menú ⋮ de la cabecera: recuadro gris vacío | Elementos `directlyVisible="false"` con visibilidad por función | Botones visibles sin visibilidad condicional |

**Permission sets que funcionaron:**
- **Usuario móvil:**
  - PSL `LightningRetailExecutionStarterPsl`.
  - `Sync_User`, `CGCloud_Retail_Sales_User`, `Consumer_Goods_Cloud_Package_User`, `CGCloud_Sales_User`, `CGCloud_Mobility_Addon`.
  - PS propio de FLS extra (campos nuevos y estándar que leen los datasources, con edición donde haga falta).
  - PS propio con View Setup + View Roles.
  - PS propio con la visibilidad del record type `Visit.cgcloud__Default`.
- **Admin que ejecuta los scripts:** `Sync_Admin`, `Consumer_Goods_Cloud_Package_Admin`, `CGCloud_Retail_Business_Admin`, y el PS de FLS extra.
- **Además:** asignar la client app TquilaONE al usuario (`cgc_sync__Sync_Client_App_Profile_Mapping__c`).
- **En una org compartida:** nada de esto va en el perfil. Todo va en permission sets propios asignados solo a los usuarios de la demo.

**Nueva UI ("Adaptive UI", nombre interno Lumina) en el móvil:**
- **Tablet:** basta el flag `MOBILE_ENHANCED_UX`.
- **Teléfono:** además hace falta el permiso piloto de org **`CGMobileNextGenExp`**. No es un permission set ni un custom permission y no está documentado. Hay que pedírselo a Salesforce (caso a Soporte o a través del Account Executive) indicando la org. Sin él, el teléfono se queda con la UI clásica.

### 1.3 Hosts de red y APIs externas

| Error | Causa | Solución |
|---|---|---|
| "Google Maps Platform rejected your request. This API is not activated on your API project" (p. 55) | La app usa la **Maps Embed API**, y en el proyecto de Google Cloud solo estaba activada la Maps JavaScript API | Activar **Maps JavaScript API y Maps Embed API** en un proyecto con facturación, y restringir la clave a esas dos APIs con cuota diaria. Para ver qué API pide la app: F12 → Red → `googleapis` |
| Sin conexión, el mapa solo dice "Parece que está desconectado" (p. 35) | El mapa y las rutas de varias paradas necesitan internet | Funcionan sin conexión la lista de visitas, el GPS y el cálculo del orden. Para la ruta, navegar parada a parada con mapas offline descargados en el móvil |
| "Login popup was blocked" (U1000) en el simulador web dentro del panel de vista previa | El panel bloquea la ventana emergente de OAuth | Abrir el simulador en Chrome (incógnito). Aun así, los iconos del menú no abrían nada; en el log aparecían "Failed to execute DQL query through the Cordova SQLite XHR Bridge" y `SQLITE_CONSTRAINT: UNIQUE constraint failed: tq_sync_status_change.Id`. **Sin confirmar; aparcado.** Probar en tablet o en dispositivo |

- **Clave de Google Maps:** se guarda en Custom Settings → System Setting → `Clb_Google_Map_Provider_License`. La pega el usuario directamente en la org, nunca por chat. Para comprobarla sin mostrarla basta mirar longitud y formato.
- No hubo otros hosts bloqueados ni problemas de CORS aparte de estos.

### 1.4 Limitaciones del entorno del asistente (Claude Code)

- **Borrados.** El clasificador de seguridad del asistente bloquea borrados por REST o Apex anónimo (p. 33, p. 16). Alternativas: marcar el registro (`Excluded__c = true`, `Active = false`, estado anulado) o que un admin lo borre a mano. Los borrados definitivos siempre con confirmación previa.
- **Panel del navegador.** Si está oculto o cambia de tamaño, los clics caen fuera de sitio (p. 34). Mejor usar `find`/`read_page` que coordenadas, y hacer por API lo que se pueda (asignación de paquetes).
- **Subida de archivos.** El panel no sube archivos (`deployment.zip`, CSV de temas, zip de iconos): los selecciona el usuario.
- **Ayuda de Salesforce.** help.salesforce.com solo se lee en texto con `HTViewHelpDoc?id=<id>&language=en_US` (p. ej. `ind.modeler_vscode_enable_adaptive_ui.htm`).

---

## 2. Instalación y configuración de la app offline

### 2.1 Requisitos de la máquina de desarrollo

- Node 20 instalado en la máquina (requisito base del runbook, junto con Git y Chrome). La CLI `sf` se ejecuta con el `sf` de npm y el Node 22 que trae el instalador de Salesforce CLI, mediante el lanzador `sf22.cmd`, sin tocar el PATH global. Todos los comandos `modeler workspace …` pasan por ese lanzador.
- Python 3.12 con setuptools, y Visual Studio Build Tools 2022 con C++ y el **Windows 10 SDK** (no el de Windows 11). Los necesitan los módulos nativos del plugin.
- Plugin de la CLI `@ind-rcg/modeler-sfdx-cli-plugin`.
- Git Bash con `MSYS_NO_PATHCONV=1`.

### 2.2 Prerrequisitos de la org (antes de instalar)

1. Idioma de la org **en_US**.
2. Apex Settings: `enableApexApprovalLockUnlock` y `enableNonCertifiedApexMdCrud`.
3. Assortment con acceso **Public Read Only**.
4. Activar Retail Execution, Translation Workbench y Account Teams.
5. **Crear antes de instalar** dos perfiles vacíos con licencia Salesforce: `CGCloud_User_Profile_Standard` y `CGCloud_Basic_Sync_Admin_Profile`. **No se asignan** al usuario móvil: no tienen API Enabled y dan 403.
6. Licencias: PSL `LightningRetailExecutionStarterPsl` disponible.
7. **Límite de dashboards dinámicos.** `cgc_sync` trae uno y, si la org ya está en el límite, la instalación se deshace entera con "Dashboard(Sync_API_Log_Dashboards/Sync_API_Logs_Dashboard) You reached the limit for dashboards run as the logged-in user" (p. 59).
   - Comprobarlo antes con `SELECT COUNT() FROM Dashboard WHERE Type = 'LoggedInUser'`.
   - Si hay que liberar hueco, un admin pasa algún dashboard a "usuario específico".
8. Un preflight de solo lectura que inventaríe paquetes, licencias, triggers, flows, reglas de validación (sobre todo las de User, Visit y RetailVisitKpi), campos obligatorios y record types. Las personalizaciones del cliente son la principal fuente de problemas (ver 5.3).

### 2.3 Orden de instalación

1. **Mobile Sync (`cgc_sync`)** primero.
2. **CG Cloud (`cgcloud`)** después. Si la instalación se bloquea con los requisitos ya cumplidos, abrir caso a Salesforce Support: en la primera org fue un fallo interno que resolvió Soporte.
3. Una org con Retail Execution "core", sin estos paquetes, **no sirve tal cual**: la app y los scripts dependen de ellos.

### 2.4 Configuración posterior (en este orden)

1. **Usuario móvil:**
   - perfil con API Enabled, View Setup, idioma, zona horaria y moneda;
   - las PSL y los PS de 1.2;
   - Sales Org y `Sales_Organization_User` (L-V 08:00–18:00);
   - `cgcloud__Mobility_Sales_Org__c` y `cgcloud__Sales_Org__c` en el usuario;
   - **`cgcloud__User_Setting__c`** del usuario.

   Antes de reutilizar un usuario real, revisar cuántas tiendas y visitas posee.
2. **Sincronización:**
   1. Comprobar que los objetos de sync están vacíos.
   2. Cargar la Sync Config **TquilaONE** (no RE_Sales, ver 4).
   3. Asignar la client app al usuario.
   4. **Batch de picklists:** `Database.executeBatch(new cgc_sync.PicklistAttributesMappingBatch());`. Sin él la app sincroniza pero no abre: "Ok" no hace nada (p. 8). La página de mapeo en Visualforce no sirve porque se topa con un límite de 1.000 objetos.
   5. Filtro de Product2 **sin** `OR null`, porque arrastra decenas de miles de productos. Si hay productos sin Sales Org que deben bajar, ampliar el Where con una condición concreta.
3. **Base del paquete:**
   - trigger settings con `Deactivate = false`;
   - números de sistema en el orden *crear inactivo → segmentos → activar*. Una validación exige número activo y, si no, no se activa (p. 10);
   - mensajes de sincronización;
   - role mapping: solo `CGCloud_Sales_User`.
4. **Datos** (demo o reales), descritos en 2.6.
5. **Traducción al final** (ver 2.7) y relanzar el batch de picklists.
6. **Paquete de la app:** subir, asignar y forzar la actualización de metadatos (2.5).
7. **Clave de Google Maps** (1.3) y regla de geocodificación de cuentas (2.6).
8. **Primer arranque en el móvil.** Si da "U0000", revisar View Setup (p. 66).

### 2.5 Paquete de la app (Modeler): generar, subir, asignar

```
sf22.cmd modeler workspace validate -p <workspace>
sf22.cmd modeler workspace build    -p <workspace>
sf22.cmd modeler workspace package  -p <workspace>   # → appl/build/deployment.zip
```

- **Siempre `build` antes de `package`.** `package` empaqueta el último build y, si no se ha hecho, se sube la versión anterior sin aviso (p. 30).
- **Antes de subir, comprobar el contenido.** En `app/clockwork/rtas.json` están las acciones compiladas, con la primera letra en minúscula.
- **Subir.** Deployment Packages (`cgc_sync__Sync_Mobile_App_Depl_Pkg__c`) → New → Upload File. Esperar "Validation completed successfully" y comprobar que el zip subido tiene el mismo tamaño que el generado.
- **Asignar por API** (`cgc_sync__Sync_Mobile_App_Depl_Pkg_As__c`). Es más fiable que la pantalla:
  - record type **`Assignment_to_User`**. El `_not_editable` da `INVALID_CROSS_REFERENCE_KEY`;
  - `Assignment_Type__c = User` y el usuario;
  - `Publishing_Date__c` **ya pasada y posterior a la de la asignación anterior**. Con fecha futura el paquete se queda en "Scheduled" (p. 41);
  - `Installation_Deadline__c`.
- **En orgs compartidas, asignar solo a los usuarios de la demo, nunca a todos.**
- **Force Client Metadata Update** sobre el paquete cada vez que haya columnas o picklists nuevas.
- **En el móvil:** forzar cierre, abrir y sincronizar.
- **Revertir:** reasignar un paquete anterior con una hora de publicación más reciente.

### 2.6 Campos, objetos y picklists nuevos en el móvil

- **Campo nuevo** (p. 37, p. 49). "El móvil solo sincroniza los campos de los field sets del tracked object, y su base de datos no crea columnas nuevas sola". Pasos:
  1. Desplegar el campo, un **field set propio** y el FLS en el PS propio (con `--dry-run` antes).
  2. Asignar el PS al usuario móvil **y** al admin.
  3. En el tracked object, `cgc_sync__Fieldset_Name_List__c = cgcloud__MobilityRelevant,<FieldSetPropio>`.
  4. Subir el paquete.
  5. **Force Client Metadata Update.**
  6. Sincronizar el móvil **antes** de probar. Sin sincronizar, no hay tabla ni columna, y no sale ningún error.
- **Objeto sincronizado nuevo** (`cgc_sync__Sync_Tracked_Object_Config__c`). Copiar el patrón de los de TquilaONE:
  - activo y client app TquilaONE;
  - Enhanced Delta y 1000 registros antes de sync completa;
  - field set propio e índice;
  - Where según el caso:
    - **por usuario:** `<lookup a User> = $User.Id`;
    - **relacionado con cuentas:** named query `Select Id from <Obj> where <lookup> in ::RelevantAccounts::` y Where `Id IN ::<NamedQuery>::`.
- **Tiendas para altas de visitas.** Por defecto RetailStore solo baja para tiendas ya visitadas. Para que el móvil pueda poner `PlaceId` en visitas nuevas, crear la named query `StoresOfRelevantAccounts` (`Select Id from RetailStore where AccountId in ::RelevantAccounts::`) y usar el Where `ID in ::StoresVisited:: OR ID in ::StoresOfRelevantAccounts::`.
- **Picklist nueva** (p. 76). El batch **no lee los dominios del paquete de la app**: recorre `cgc_sync__Sync_Mobile_App_PL_Map__c`. Pasos:
  1. Crear `cgc_sync__Sync_Mobile_App_Domain__c` (Name = dominio).
  2. Crear `Sync_Mobile_App_PL_Map__c` con Object, Field, Domain y `HasChildren = true`. Poner **`Has_Empty_Item__c = true`** si el campo puede ir vacío: con `false`, la capa de sync rellena las altas con el primer valor (p. 79).
  3. Relanzar el batch y hacer Force Client Metadata Update.
- **Custom metadata.** El móvil no la descarga. Datos como los festivos van fijos en un datasource de la app o en un objeto sincronizado.
- **Antes de cambiar** Where o field sets, guardar copia de los valores anteriores en JSON.

### 2.7 Idioma

- La app usa `User.LanguageLocaleKey` si coincide con uno de los `Language_1..4` de la Sales Org, tanto para los textos de la app como para los de datos (`*_Language_N__c`).
- El estándar solo reconoce el código exacto (y `en_US` → `en`), así que un usuario `en_GB` cae al idioma 1 (p. 57). Si hay locales de país, se puede personalizar `DsBoUser_sf` para que compare por las dos primeras letras.
- El idioma se lee al arrancar: después de cambiarlo, sincronizar y forzar cierre (p. 36).
- Ejecutar el script de traducción al final de la carga y relanzar el batch de picklists.

### 2.8 Datos que la app necesita

- **Clientes:**
  - `Account_Extension` con roles; el paquete no la crea (p. 14). Para pedidos: Orderer `Direct` + entrega, pagador y factura (p. 22);
  - `cgcloud__Account_Manager__c` del usuario, que es lo que hace que bajen;
  - plantilla de cliente de la misma Sales Org. `Sales_Org__c` es una fórmula (p. 20).
- **Cuentas con `ParentId`:** el padre necesita plantilla de la misma Sales Org (p. 63). Revisarlo antes de elegir cuentas.
- **Visitas:**
  - record type `Editable`, `Creation_Mode = Automatically`;
  - **VisitorId** (sin él no bajan) y **Responsible** (ver 3.6);
  - `PlaceId` = RetailStore;
  - `PlannedVisitStartTime/EndTime`. Start_Date y Duration son fórmulas (p. 21).
- **Qué baja al móvil:** visitas de −7 a +14 días; clientes por Account Manager; tareas por `ParentId in ::RelevantVisitsforUserCockpit::`.
- **Coordenadas:** la agenda y "Crear ruta" leen `Account.ShippingLatitude/Longitude`, no las de la tienda (p. 29). Activar la regla de integración **Geocodes for Account Shipping Address** o copiar las coordenadas.
- **Store check:**
  - `Consider_POS_Check__c = true` o no salen las pestañas de POS (p. 17);
  - `Condition_Answers` y `Score_Relevant_Answers` terminados en `;` (p. 18);
  - preguntas copiadas de la plantilla con `Excluded__c = true` (p. 16);
  - Standard Jobs, no Job Lists (p. 19).
- **Pedidos:** listados + named query `ListingAssortmentsForUser` + sync de Assortment, o el pedido sale vacío (p. 23).
- **Contratos:** en estado Committed no se editan; pasar a Planning, editar y volver a Committed (p. 27). La app estándar los oculta con roles `ReservedForFutureUse_*`, así que hay que cambiar el rol a `RetailUser` en las UIs (p. 26).

### 2.9 Visitas de Retail Execution con action plans (ordenador y móvil)

- **Ordenador:** la visita debe ir **sin visit template**. Con template, al iniciarla sale "You can't start a template-based visit. Click View Questions to answer any visit-related questions, and then click Complete Visit.". El mensaje viene del trigger del paquete y ningún campo de la template lo evita.
- **Móvil:** las visitas sin template salen en Your Day. La Agenda y Advanced Your Day las ocultan por un `JOIN` interno con la template; se arregla con `LEFT JOIN` (p. 69, p. 87).
- **Action plan template:**
  - solo se crean planes desde una versión publicada (`Status = Final`);
  - una visita admite **un** plan Retail. Si no, "FIELD_INTEGRITY_EXCEPTION";
  - si el cliente tiene un flow que pone su propio plan a cada visita, hay que decidir con su admin qué template se usa.
- **Planes creados por API:** `ActionPlanType = Retail`, `TargetId` = visita, `OwnerId` = usuario móvil. Además, el usuario necesita lectura sobre la template (p. 81).

---

## 3. Errores de desarrollo y despliegue

### 3.1 CLI, Windows y metadatos

| Error | Causa | Solución |
|---|---|---|
| "No 'mode' found in 'body' entry" (p. 64) | `sf api request rest -X DELETE` (beta) falla en esa versión | `sf data delete record` o `sf data delete bulk` |
| Texto vacío donde había comillas invertidas tras editar con `node -e "..."` (p. 50) | Bash ejecuta lo que va entre comillas invertidas | Editar con un script en fichero |
| "Description: data value too large … (max length=255)" al desplegar un PS (p. 67) | La descripción admite 255 caracteres | Acortarla |
| `RunSpecifiedTests` no pasa | Exige 75 % de cobertura **por clase** | Tests completos. En sandbox se puede desplegar sin tests y lanzarlos aparte |
| "LimitException" al capturar `AuraHandledException` en Apex anónimo | No se puede capturar ahí | Probar esa validación en una clase de test |

- **Al desplegar:**
  - siempre `--dry-run` antes;
  - antes, `retrieve` de lo que se va a tocar a una carpeta de reversión;
  - no redesplegar triggers ajenos con 0 % de cobertura.
- **Probar en servidor sin dejar datos:** Apex anónimo que hace el cambio, consulta y lanza una excepción final para que todo se deshaga.

### 3.2 Build y validación del Modeler

| Error | Causa | Solución |
|---|---|---|
| "file name must include 'My'" (p. 31) | Las funciones propias llevan prefijo `My` | `LoX.MyFuncion.bl.js`, `@function myFuncion`, `@namespace CUSTOM` |
| "The function body is set out of the insertion range" / "Invalid regular expression" | Código fuera de las marcas "Add your customizing javaScript code below/above", o `return` que no es `return promise;` | Todo el código dentro de las marcas, terminando en `return promise;` |
| "Element 'ImageButton': This element is not expected. Expected is ( ButtonGroup )" y "Actions with a ButtonGroup supports at most 1 standalone ImageButton. Found 2" (p. 65) | En la nueva UI, la tarjeta de bienvenida admite 2 `ImageButton`, o 1 + 1 `ButtonGroup` | Un botón suelto y los demás en un `ButtonGroup` |
| "Paquete subido no cambia nada" (p. 30) | `package` sin `build` previo | build → package |

- **Etiquetas nuevas:** en `<Global>` de cada `*.locale.xml` y en `Global Labels.globallabel.xml`.
- **Ficheros XML:** respetar sus finales de línea CRLF.
- **Copias antes de tocar nada:** en `.orig_backup/`, con un sufijo por cambio para poder revertir fichero a fichero.
- **Cambios en el workspace:** aplicarlos con scripts idempotentes que se puedan volver a ejecutar.
- **Tamaños de dominio:** `DomString` admite 30 caracteres; `DomText` y `DomVariant` 256; `DomPKey` 34 (cuenta para claves compuestas calculadas). Para textos largos, tipo `String`.

### 3.3 Base local (SQLite) y datasources

| Error | Causa | Solución |
|---|---|---|
| "no such column: Account.Fax" (p. 49) | Sin FLS la columna no existe, y la consulta entera falla | FLS + Force Client Metadata Update |
| Visitas sin template que no salen en la Agenda; "0 Visits" en un contador y "0 / 4" en otro (p. 69, p. 87) | Hay varios datasources (`DsLoAgendaOverview_sf`, `DsLuCallCountByDate_sf`) con `JOIN` interno contra `Visit_Template__c` | `LEFT JOIN` con valores por defecto. Revisar **todos** los datasources que cuentan o listan visitas |
| `FW_EXCEPTION` "Can not find property name to map to property calendarTitle" (p. 77) | Dos propiedades de un list item apuntan a la misma columna | Una propiedad sin `dataSourceProperty`, rellenada en la BL |
| Tareas propias que abren la pantalla de Inventory Check (p. 70) | Se decidía por un campo con dominio Toggle cuyo valor no llega al móvil | Decidir por un texto calculado en SQL. **No decidir sobre dominios Toggle** |
| Horas raras ("19:33") en listas (p. 44) | `Facade.getListAsync` devuelve valores en bruto | Usar los getters del list item (`li.getTimeFrom()`) |

- **Fechas en la base local:**
  - se guardan en **segundos Unix**: `date(x,'unixepoch','localtime')`;
  - en las escrituras (mappings, `putTrackedObjectInTransaction`) van en **milisegundos**: `Utils.unixepochToTicks(Utils.convertForDB(ansi,"DomDate"))` o `Date.getTime()`;
  - mezclar los dos formatos da fechas absurdas sin ningún error.
- **Datasources externos:** `Utils.replaceMacrosParam(sql, params)`.
- **`getListAsync`:** `Facade.getListAsync("LoNombre", objetoPlano)` admite claves planas.

### 3.4 Lógica de negocio (BL JavaScript)

- **Visitas movidas que no guardan la hora** (costó dos paquetes).
  - Causa: `BoSfHelper.saveTrackedObject` escribe `PlannedVisitStartTime/EndTime` desde dos sitios, `beginTime`/`finishTime` y las columnas que calcula `saveAsync` desde timeFrom/timeThru. Además, `saveAsync` monta el fin sin convertir el formato `"HH:MM:SS.000Z"`.
  - Solución: rellenar dateFrom/timeFrom/dateThru/timeThru **y** `beginTime`/`finishTime` (`Utils.convertDateTime2Ansi`), y llamar a `saveTrackedObject` con las horas en milisegundos.
- **"Error occurred" al cambiar de semana en el calendario** (p. 43). El evento `CalendarDateRangeChangedEvent` envía `Event.dateFrom/dateThru`, no `plannedStartDate`.
- **Calendario en blanco y recarga en bucle** (p. 46). No recargar en `CalendarDateRangeChangedEvent`. El evento es obligatorio declararlo: apuntarlo a una acción vacía y cargar un rango amplio.
- **Lógica que solo funciona desde un sitio** (p. 48). El asistente de nueva visita se abre desde 5 procesos. La lógica de creación va en `Call::CreateNewCallProcess`; buscar todas las llamadas a `Call::CreateNewWizardProcess`.
- **Elementos sintéticos en la agenda** (p. ej. festivos). En la nueva UI, la tarjeta de visitas de Your Day llama a `getCallsByDate` con `numberOfListItems = null`, igual que la agenda. Para excluirlos de la tarjeta hace falta una marca explícita.
  - Además, deben tener estado no "Planned" para que "Cancelar todas" no los coja.
  - Sus claves deben caber en `DomPKey` (34 caracteres).
- **Cancelar visitas sin plantilla** (p. 82). `BoCall.cancel` necesita la plantilla; en estas visitas hay que escribir Status, motivo y comentario directamente.
- **Detección de conexión:** `navigator.onLine`.

### 3.5 Interfaz y procesos

- **Desplegable que no se abre** (p. 74). Falta `DropdownOpeningEvent` → acción `DropdownOpening` (LOGIC `Utils.identity`).
- **Pedir un texto al usuario.** `MessageBox.displayMessage` no admite campos de texto: hay que abrir una pantalla (subproceso que devuelve el valor con `ReturnValues`) (p. 72).
- **Selector − / + en campos decimales** (p. 71). Se quita con `stepperEnabledBinding` = '0'.
- **Icono roto de visita completada** (p. 52). El nombre del icono es `ClbTypeStatus_<Tipo>_<Estado>_<Color>`, y el estándar solo trae color para Planned e InProgress. Solución: alias en los locales.
- **Opción de menú nueva en visitas** (p. 82). Hay que ponerla en los **tres** menús: Agenda, Advanced Your Day y Your Day.
- **Nueva UI:** las pantallas son `*LuminaUI` aparte. Lo que se añade a una pantalla clásica hay que replicarlo; la lógica, los procesos y los datasources son comunes.
- **Limitaciones del estándar** (p. 39, p. 40):
  - el MessageBox no tiene espaciado ni botón de cerrar;
  - el contador del resumen es un plugin v1 sin eventos;
  - no hay cabecera libre encima de una lista agrupada.

### 3.6 Altas sin conexión y subidas (lo que más costó)

| Error | Causa | Solución |
|---|---|---|
| "Record Type ID: this ID value isn't valid for the user: 012000000000000AAA" y luego "…for the user: " (vacío) (p. 78) | La capa de sync pone el record type por defecto del usuario (Master) o `' '`, y Salesforce rechaza los dos | PS con el record type `Visit.cgcloud__Default` visible **y** la app pone su Id explícito, buscado en la tabla `RecordType` local por `SobjectType`/`DeveloperName` (sin Ids fijos) |
| La visita sube con el primer valor de una picklist que nadie ha tocado (p. 79) | Mapeo de picklist con `Has_Empty_Item = false`: la capa de sync rellena el valor | `Has_Empty_Item__c = true` + batch. Dejarlo vacío en la BL **no sirve** |
| `UPLOAD_ERROR` "… FIELD_CUSTOM_VALIDATION_EXCEPTION: The Customer and the Visit must have the same Sales Org." (p. 80) | El estándar pone `PlaceId` = "Default Location", y un flow del cliente necesita la RetailStore para poner el cliente | La app pone la tienda del cliente en `PlaceId`, con las tiendas sincronizadas por `StoresOfRelevantAccounts` |
| "MISSING_UPLOAD_GRAPH_DEPENDENT_NODE" "Missing dependency 'AssessmentTaskDefinitionId,ParentId' (Local_…)" y "Related record for field: Visit ID was not found" (p. 84) | Los hijos (tareas) se guardaban en otra transacción, antes que la visita nueva | **Todo hijo de un registro creado en el móvil va en la misma transacción que el padre y detrás de él** (en `BoCall.saveAsync`, después de `deferreds[0]`). Los registros que ya fallaron se reintentan para siempre: borrar los datos de la app |
| La visita nueva se abre vacía; visitas de ordenador que no salen en el calendario ni se pueden rechazar (p. 85) | El ordenador rellena `VisitorId`; el móvil usa `cgcloud__Responsible__c` en agenda, planificador y rechazo, y `VisitorId` en Your Day | Rellenar **siempre los dos**: trigger before insert en servidor y BL en el móvil |
| Valor de picklist inexistente (p. 86) | Se escribía "Alta"/"Baja" en `VisitPriority`, que solo admite High/Medium/Low | Usar los valores API |
| "Cannot invoke "String.hashCode()" because "<local20>" is null" al abrir en ordenador una visita creada en el móvil (p. 86) | La página de Visit del cliente falla si su lookup propio a la tienda está vacío. No queda log de Apex | El servidor copia `PlaceId` a ese lookup en before insert |
| Visita creada **y completada** sin conexión: llega Completed pero sin KPIs; "Failed to upload 5 record(s)" (p. 88) | **Compactación del sync:** un registro creado y modificado antes de sincronizar sube como **un solo alta** con su estado final, con los hijos en la misma transacción. Una regla de validación del cliente que bloquea KPIs de visitas Completed tumba la transacción entera | Que la regla deje pasar KPIs de una visita que se está creando en ese momento: `AND(OR(ISPICKVAL(Visit.Status,"Completed"),ISPICKVAL(Visit.Status,"Abandoned")), NOT(AND(ISNEW(), Visit.CreatedDate > NOW() - (5/1440))))`. La lógica de servidor que actúa "solo en visitas abiertas" tampoco debe saltarse las que llegan ya cerradas en el alta |

**Reglas generales de subida:**
- **Lo que rellena la capa de sync** (record type, picklists sin vacío) no se arregla en la BL: hay que poner un valor válido o cambiar la configuración.
- **Un registro que falla al subir** se queda en la cola y falla en cada sincronización, aunque se instale el arreglo. Hay que borrar los datos de la app.
- **Para diagnosticar sin el dispositivo** (lo primero ante cualquier fallo):
  - `cgc_sync__Sync_Mobile_App_Depl_Pkg_Inst__c`: qué paquete hay instalado;
  - `cgc_sync__Sync_Mobile_App_Log__c`: campos `Event_Code__c` (`UPLOAD_ERROR`, `FW_EXCEPTION`, `XHR_FAIL`), `Message__c`, `Details__c` y `Generated_At__c`. En los `UPLOAD_ERROR`, `Details__c` trae el registro exacto que envió el móvil;
  - preguntar qué muestra el móvil: si tampoco cambió allí, el fallo es local; si allí sí cambió, está en la subida o en la org;
  - para fallos de arranque: TraceFlag del usuario y `cgc_sync__Sync_Debug_Session__mdt`.

### 3.7 Servidor (Apex, triggers, flows)

| Error | Causa | Solución |
|---|---|---|
| "Too many SOQL queries: 101" al insertar visitas (p. 13) | Trigger del cliente no bulkificado | Lotes pequeños (2) y batch con tamaño de bloque configurable |
| Inserción de visitas rechazada (p. 12) | Un trigger del cliente exige `PlaceId` = RetailStore con State | Una RetailStore por cliente |
| "No se pueden eliminar visitas. Pase el estado a 'Nula'" al borrar un Event (p. 47) | Personalización del cliente | Anular con su campo de estado; no borrar |
| "SFA VisitAfterInsertUpdateV2 process failed … System.NullPointerException" en un test (p. 75) | El flow del cliente falla con datos de test | `SeeAllData=true` sobre una visita existente (se deshace al acabar) |
| "FIELD_INTEGRITY_EXCEPTION" al crear un ActionPlan | Versión de template no publicada, o la visita ya tiene un plan Retail | Publicar; quitar el plan automático |
| "The Parent Customer and the Customer Template must have the same Sales Org" (p. 63) | La cuenta padre no tiene plantilla de esa Sales Org | Dejar fuera esas cuentas o acordarlo con el cliente |

- **Orden de ejecución:** los flows after save corren **después** de los triggers after. Para actuar después de un flow del cliente, encolar un Queueable con reintentos limitados (3).
- **Plan creado sin items:** no cuenta como hecho. Borrarlo y rehacerlo, y antes de crear planes compartir la template con el usuario.
- **Interruptor sin desplegar:** activar la lógica solo para los usuarios de una etiqueta personalizada; con `NONE` se apaga.
- **`RetailVisitKpi.AssessmentTaskId`** no es editable.

### 3.8 Ordenador (LWC y flows)

- **Note Task estándar:** da error en rojo siempre, porque monta un formulario sobre `ContentNote`, que la UI API no soporta. Se sustituyó por un flow + LWC propios.
- **Tareas RecordAction:** solo se completan cuando el flow termina. Hay que colgar los datos de la tarea del plan y terminar con `FlowNavigationFinishEvent`.
- **LWC compartido con otro desarrollador:** cada despliegue suyo borra los cambios propios. Antes de tocarlo:
  - comprobar `LastModifiedBy`;
  - marcar los bloques propios;
  - preparar un parche que se pueda reaplicar.

### 3.9 Carga de datos

- **Ficheros CSV del paquete** (p. 9). Traen fechas US (MM/DD/YYYY), lookups por HKey, etiquetas repetidas y record types de otros objetos. Hay que cargarlos con un cargador propio que lo resuelva, filtrando a la Sales Org que se usa.
- **"Unable to create/update fields: Sales_Org"** (p. 20). El campo es una fórmula: se pone la plantilla, no el campo.
- **Scripts que se reutilizan en otra org:**
  - caché de describes por org (p. 61);
  - copias de seguridad con el alias en el nombre (p. 62);
  - resolver todo por nombre (usuario, Sales Org, record types, plantillas), sin Ids fijos.
- **El script no reconocía registros ya creados tras traducir** (p. 58). Buscar en todos los huecos de idioma.
- **Cambios masivos:** filtrar siempre por un identificador propio de los datos de demo, nunca por atributos como la ciudad. Un filtro por ciudad tocó una cuenta ajena (p. 32).

---

## 4. Lo que NO hay que volver a hacer

| No hacer | Por qué | En su lugar |
|---|---|---|
| Usar la Sync Config **RE_Sales** | "U2005" en "Downloading Data": usa objetos que la org no tiene (p. 7) | TquilaONE |
| Asignar al usuario móvil los perfiles `CGCloud_*` vacíos | Sin API Enabled: 403 (p. 6) | Perfil con API Enabled + PS |
| Dar todos los custom permissions `CGCloud_*` | La app arranca en Tours (p. 11) | Solo `CGCloud_Sales_User` |
| Construir un calendario propio con `CalendarControl` | Tres versiones con pantallas en blanco y bucles (p. 43, 46, 56) | Calendario estándar (`Call::AgendaProcess`, Week / DayWithMap). Antes de desarrollar una pantalla, buscar si ya existe |
| Dejar `RecordTypeId` vacío o `" "` en la BL | La capa de sync lo sobrescribe y Salesforce rechaza `" "` (p. 78) | Id explícito + record type visible |
| Vaciar picklists desde la BL o cambiar el dominio a `DomText` | La capa de sync las rellena (p. 79) | `Has_Empty_Item__c = true` |
| Mover visitas con `reschedule` + `saveAsync` | Guarda el orden pero no la hora | `beginTime`/`finishTime` + `saveTrackedObject` |
| Guardar hijos en una transacción aparte | "MISSING_UPLOAD_GRAPH_DEPENDENT_NODE" (p. 84) | Misma transacción, detrás del padre |
| Que solo el servidor cree las tareas de una visita nueva | El móvil no las tiene al crearla (p. 83) | El móvil las crea; el servidor las enlaza al plan |
| Suponer que "crear y completar sin conexión" sube como en línea | Se compacta en un alta con estado final (p. 88) | Revisar reglas de validación y lógica de servidor contra ese caso |
| Usar visit templates para Retail Execution en ordenador | Error del trigger del paquete, que no se puede evitar | Visitas sin template + action plans |
| Usar el Note Task estándar | Error en rojo con `ContentNote` | Flow + LWC propios |
| Decidir en un proceso por un campo con dominio Toggle | El valor puede no llegar al móvil (p. 70) | Texto calculado en SQL |
| Recargar datos en `CalendarDateRangeChangedEvent` | Bucle (p. 46) | Acción vacía |
| `package` sin `build` | Sube la versión anterior sin aviso (p. 30) | build → package |
| Asignar paquetes con fecha futura o con el record type `_not_editable` | "Scheduled" / `INVALID_CROSS_REFERENCE_KEY` | `Assignment_to_User`, hora pasada |
| Probar sin sincronizar tras un objeto o campo nuevo | No hay columna y no da error | Force Client Metadata Update + sincronizar |
| Cambiar código del móvil por suposición | Se perdieron varias rondas de subida y prueba | Leer primero `Details__c` del log y preguntar qué muestra el móvil |
| Probar el simulador web dentro del panel de vista previa del asistente | La ventana emergente de OAuth se bloquea; además, los iconos no abren | Tablet o dispositivo |
| Mapa embebido y rutas de varias paradas sin conexión | Necesitan internet | Navegar parada a parada con mapas offline |
| Tocar perfiles o seguridad de toda la org en una sandbox compartida | Afecta a otros equipos | PS propios y cambios con aprobación y forma de revertir |
| Saltarse las reglas de validación de User | Son políticas del cliente (p. 60) | Usuario cedido por la org |
| Poner plantilla CG a cuentas agrupadoras de otros dueños | Toca miles de cuentas ajenas (p. 63) | Dejarlas fuera |
| Borrar planes y tareas creados por un flow esperando recrearlos | No salen iguales | Copia JSON previa y papelera (15 días) |
| `sf api request rest -X DELETE` y `&` en URLs con un lanzador `.cmd` | Falla (p. 64, p. 47) | `sf data delete`, scripts Node |
| Editar ficheros con `node -e` y comillas invertidas | Bash las ejecuta (p. 50) | Script en fichero |
| Ids fijos en scripts | No son portables | Resolver por nombre |
| Revertir un LWC compartido sin mirar quién lo cambió después | Pisa cambios ajenos | Quitar solo los bloques propios |

---

## 5. Checklist de arranque para un proyecto nuevo

### 5.1 Antes de empezar
- [ ] Acordar quién hace logins, sube paquetes de la app y aprueba cambios de configuración. Las credenciales nunca pasan por el asistente.
- [ ] Saber si la sandbox es compartida y qué no se puede tocar (perfiles, sharing, datos de otros).
- [ ] Máquina: Node 20 + Node 22 (lanzador `sf`), Python 3.12, VS Build Tools + Windows SDK, plugin del Modeler, `MSYS_NO_PATHCONV=1`.
- [ ] Abrir un runbook desde el primer día: pasos, versiones del paquete, problemas numerados y cómo revertir cada cambio.

### 5.2 Org
- [ ] Preflight de solo lectura: paquetes, licencias (PSL), idioma en_US, Apex settings, Assortment, Retail Execution, Translation Workbench, Account Teams.
- [ ] Contar los dashboards dinámicos antes de instalar `cgc_sync`.
- [ ] Instalar Mobile Sync → CG Cloud.
- [ ] Inventario de personalizaciones del cliente (ver 5.3).

### 5.3 Personalizaciones del cliente que hay que revisar
- [ ] Triggers de Visit: bulkificación, `PlaceId` obligatorio y tipo.
- [ ] Flows after insert de Visit: si dependen de la tienda o crean planes de acción.
- [ ] Reglas de validación de User, Visit, Account y **RetailVisitKpi** (caso crear y completar sin conexión).
- [ ] Objetos que no se dejan borrar (Events).
- [ ] Qué campo indica quién lleva la visita: `VisitorId` y/o `Responsible`.
- [ ] Lookups propios que exigen las páginas de ordenador.
- [ ] Sharing de `AssessmentTask` y de las action plan templates.
- [ ] Cuentas con `ParentId` sin plantilla o de otra Sales Org.
- [ ] Campos obligatorios propios (p. ej. en Product2).

### 5.4 Usuario móvil
- [ ] Perfil con API Enabled y **View Setup + View Roles**. Los perfiles `CGCloud_*` no se asignan.
- [ ] PSL `LightningRetailExecutionStarterPsl` y PS de CG/Sync. PS propios de FLS extra y record type de Visit visible.
- [ ] Sales Org, `Sales_Organization_User`, `Mobility_Sales_Org`, **`User_Setting__c`**.
- [ ] Solo `CGCloud_Sales_User` como custom permission de rol.
- [ ] Idioma alineado con `Language_1..4` de la Sales Org, zona horaria y moneda.
- [ ] Client app TquilaONE asignada.

### 5.5 Sincronización y datos
- [ ] Sync Config TquilaONE (no RE_Sales) con `Custom_User_Field`.
- [ ] Batch `PicklistAttributesMappingBatch`.
- [ ] Filtro de Product2 sin `OR null`.
- [ ] Números de sistema: inactivo → segmentos → activar.
- [ ] Clientes con Account_Extension, roles, Account Manager y plantilla.
- [ ] Visitas con VisitorId + Responsible, PlaceId = tienda y record type correcto.
- [ ] Coordenadas en `Account.Shipping*` (regla de geocodificación).
- [ ] `StoresOfRelevantAccounts` si el usuario va a crear visitas en el móvil.
- [ ] Traducción al final + batch de picklists.

### 5.6 App
- [ ] validate → build → package; revisar `rtas.json`.
- [ ] Subir, comprobar el tamaño y asignar por API solo a los usuarios de la demo (`Assignment_to_User`, hora pasada).
- [ ] Force Client Metadata Update con cada campo o picklist nuevos.
- [ ] Clave de Google Maps (JavaScript + Embed API, proyecto con facturación), pegada por el usuario.
- [ ] Nueva UI: flag `MOBILE_ENHANCED_UX`; en teléfono, pedir a Salesforce el permiso piloto `CGMobileNextGenExp` con tiempo.
- [ ] Copia de los originales del workspace antes de cada cambio.

### 5.7 Prueba en el móvil (cada versión)
- [ ] Forzar cierre → abrir → sincronizar.
- [ ] Probar en línea **y** sin conexión: crear, mover, completar y rechazar visitas antes de sincronizar.
- [ ] Después de cada prueba, revisar `Sync_Mobile_App_Log__c` (sin `UPLOAD_ERROR`) y los registros en la org: horas, record type, PlaceId, picklists, KPIs y tareas.
- [ ] Si algo falló al subir: instalar el arreglo y **borrar los datos de la app**.
