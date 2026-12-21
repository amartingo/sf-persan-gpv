# sf-persan-gpv

- Org de trabajo: sandbox `valid` de Persan (host `persan--valid.sandbox.my.salesforce.com`), alias CLI `validpersan`. Login URL: `https://test.salesforce.com`.
- Trabaja siempre contra esa sandbox. No despliegues a otras orgs ni a producción desde esta sesión.
- No cambies ajustes globales de la org ni automatizaciones existentes sin el visto bueno del responsable.
- TODO: añadir aquí prefijo de metadatos, convenciones de nombres y enlaces a los documentos de diseño (`docs/`) cuando existan.

## Sesiones en la nube

Al empezar una sesión en la nube (`CLAUDE_CODE_REMOTE=true`), ejecuta `bash scripts/cloud/sf-setup.sh` antes de cualquier trabajo contra la org:

- El script instala Salesforce CLI si hace falta y autentica la org `validpersan` usando la variable `SF_AUTH_URL` del entorno cloud.
- Nunca imprimas, copies a ficheros del repo ni registres el valor de `SF_AUTH_URL`.
- Si el script indica que `SF_AUTH_URL` no está definida, o falla el login, avisa en tu respuesta y no intentes otras formas de autenticarte.
