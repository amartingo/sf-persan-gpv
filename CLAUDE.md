# sf-persan-gpv

- Org de trabajo: sandbox `valid` de Persan (host `persan--valid.sandbox.my.salesforce.com`), alias CLI `validpersan`. Login URL: `https://test.salesforce.com`.
- Trabaja siempre contra esa sandbox. No despliegues a otras orgs ni a producción desde esta sesión.
- No cambies ajustes globales de la org ni automatizaciones existentes sin el visto bueno del responsable.
- TODO: añadir aquí prefijo de metadatos, convenciones de nombres y enlaces a los documentos de diseño (`docs/`) cuando existan.

## Lecciones de proyectos anteriores

Lee `docs/lecciones-cg-offline.md` antes de tocar Consumer Goods Cloud, la app móvil offline, Visit/Retail Execution, permisos de usuarios o cargas de datos. Reglas que aplican siempre en este repo:

- **Preflight de solo lectura** antes de desarrollar: paquetes, licencias, triggers, flows, reglas de validación (User, Visit, Account, RetailVisitKpi), campos obligatorios y record types. Las personalizaciones del cliente son la principal fuente de errores.
- **Seguridad:** nada en perfiles; permission sets propios asignados solo a los usuarios del proyecto. No saltarse reglas de validación del cliente.
- **Despliegues:** `retrieve` a una carpeta de reversión, después `--dry-run`, después el despliegue. No redesplegar triggers ajenos.
- **Datos y scripts:** sin Ids fijos (resolver por nombre); cambios masivos filtrados por un identificador propio; copia JSON antes de modificar o borrar; borrados solo con confirmación.
- **App offline (si aplica):** antes de cambiar código del móvil, leer `cgc_sync__Sync_Mobile_App_Log__c` (`Details__c`); hijos de registros creados en el móvil en la misma transacción que el padre; probar siempre el caso "crear y completar sin conexión".
- Lo específico de Windows (`sf22.cmd`, `MSYS_NO_PATHCONV`, Build Tools) no aplica a las sesiones en la nube.

## Sesiones en la nube

Al empezar una sesión en la nube (`CLAUDE_CODE_REMOTE=true`), ejecuta `bash scripts/cloud/sf-setup.sh` antes de cualquier trabajo contra la org:

- El script instala Salesforce CLI si hace falta y autentica la org `validpersan` usando la variable `SF_AUTH_URL` del entorno cloud.
- Nunca imprimas, copies a ficheros del repo ni registres el valor de `SF_AUTH_URL`.
- Si el script indica que `SF_AUTH_URL` no está definida, o falla el login, avisa en tu respuesta y no intentes otras formas de autenticarte.
