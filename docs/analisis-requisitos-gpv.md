# Análisis de requisitos: app GPV offline (Persan)

Análisis de la propuesta "Gestión Puntos de Venta" (diciembre 2026) y del Excel `DISEÑO_FUNCIONAL._GPV.xlsx` (REQ-001 a REQ-028), con el estado actual de la sandbox `validpersan` en la parte de productos y las decisiones tomadas con el responsable.

- **Fecha:** 21/12/2026.
- **Lecciones aplicables:** `docs/lecciones-cg-offline.md`.
- **Alcance:** la propuesta trata cualquier cambio sobre el alcance como ampliación.

---

## 1. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Plataforma offline | **App offline de Consumer Goods Cloud.** El GPV sincroniza una vez al día, al llegar a casa |
| Creación de visitas | Las crea el GPV sobre la marcha (sin conexión) o la noche anterior (con conexión). Sin rutero ni visitas programadas |
| Usuarios | 3 GPV. Licencia Salesforce + app offline de CG |
| Parámetros | Custom Metadata del proyecto: nº de visitas consecutivas (N = 2) para REQ-014 y REQ-020, % de variación de precio para REQ-014 y buzón de destino de los emails |
| Emails | Un único buzón, configurable |
| REQ-019 | Valores: comprobado, no comprobado por falta de stock, no comprobado, con cambios, sin cambios, EAN erróneo |
| REQ-021 | Cadena = cuenta padre; tienda = cuenta hija (`ParentId`). La visita apunta a la tienda; la cadena se obtiene de la cuenta padre |
| Multipaís (REQ-005) | Dentro del alcance. Una Sales Org por país, hasta 4 idiomas por Sales Org |
| Oportunidades (REQ-025/026) | Se crean online, fuera de la app CG. En la app, negociaciones vigentes en solo lectura |
| Fuera de alcance | REQ-023 (visitas programadas), REQ-027 (corrección posterior por roles), REQ-028 (rutero), frecuencia de la integración, envío del EAN-13 desde SAP |

---

## 2. Requisitos

### 2.1 Integración y modelo de datos

| REQ | Requisito | Matiz de Persan |
|---|---|---|
| 001 | SAP → SF: materiales con EAN y código SAP; SAP es el maestro | "Cada GPV ve solo sus tiendas" (requisito de visibilidad) |
| 002 | SF → SAP: materiales de competencia creados por los agentes | Se envían al crearse |
| 004 | Multiidioma | — |
| 005 | Multipaís | En el Excel, no en la propuesta. Dentro del alcance |
| 006 | Multimoneda | — |
| 021 | Visita relacionada con tienda y cadena | Cadena = cuenta padre |

### 2.2 Visita

| REQ | Requisito | Matiz de Persan |
|---|---|---|
| 003 | Agenda: ver y crear visitas | El GPV crea sus visitas; nada programado |
| 007 | Gestión de visitas offline | Ver 1: sincronización diaria; visitas también creadas sin conexión |
| 008 | Escaneo ágil: abre el material o lo crea; aviso de EAN erróneo | — |
| 009 | Toma de datos por material (surtido, precio, facing, rotura) | No va a SAP |
| 010 | Fotos por producto | — |
| 011 | Alta de producto de competencia con datos y fotos | Sin IA |
| 012 | Precarga de los datos de la visita anterior | — |
| 013 | Check de comprobación por producto | — |
| 015 | Promoción o descuento por producto | + chequeo de la promoción y observaciones |
| 016 | Notas | A nivel de visita **y de material** |
| 017 | Fotos de incidencias | — |
| 019 | Tipo de comprobación | Valores en 1 |
| 020 | Aviso de productos no comprobados en N visitas | N = 2 |
| 025 | Crear oportunidad desde la visita | Online |
| 026 | Ver negociaciones vigentes | + "poder chequearlas" |

### 2.3 Alertas, informes y posventa

| REQ | Requisito |
|---|---|
| 014 | Email por variación de precio o rotura de stock en N = 2 visitas consecutivas (umbral en Custom Metadata) |
| 018 | Email de incidencia con descripción y fotos |
| 022 | Email por producto nuevo, con fotos |
| 024 | 2 informes estándar exportables. Comentario de Persan: "podrán modificar datos de las visitas" |
| 027 | Fuera de alcance por ahora |
| 023 / 028 | No validados; futuro |

---

## 3. Estado de la org `validpersan` (productos)

Revisión de solo lectura del 21/12/2026.

### 3.1 Productos

- 445 productos, todos de la Sales Org `OVPE`: 143 activos y 302 inactivos.
- Los crea y actualiza el usuario de integración "SAP Connect-CRM" (última carga: 31/05/2026). **La integración SAP → SF ya existe**; REQ-001 la amplía.
- `Name` = número de material SAP. Descripción en `Description`. `SAP_Product_Id__c` = Sales Org + material (`OVPE060011837`), sin duplicados.
- Campos propios: `EAN__c`, `Variedad__c`, `Descripcion_Variedad__c`, `Segment__c`, `Material_Group1-3__c`, `Material_Type__c`, `SAP_Status_Description__c`, pesos, cajas por capa y palé, lavados…
- Campos CG sin usar: sin record type, sin plantilla (`cgcloud__Product_Template__c`), sin Product Level, `cgcloud__GTIN__c` y `cgcloud__Description_1_Language_1__c` vacíos. Ningún producto marcado como competencia.

### 3.2 Calidad del EAN (afecta a REQ-008)

| Dato | Valor |
|---|---|
| Productos sin EAN | 170 |
| EAN de 14 dígitos (parecen GTIN-14 de caja) | 246 |
| EAN de 13 dígitos (unidad de consumo) | 29 |
| EAN duplicados (todos / solo activos) | 52 / 25 |
| Dígito de control inválido | 0 |

En el lineal se escanea el EAN-13 de la unidad. Un GTIN-14 no se convierte en EAN-13 quitando un dígito, porque cambia el dígito de control. **Riesgo:** mientras SAP no envíe el EAN-13 (fuera de esta propuesta), el escaneo solo encontrará 29 productos y el resto acabará como "no encontrado" o en altas duplicadas.

### 3.3 Automatizaciones sobre productos

- **`Productos_comprueba_estado_productos`** (flow after save, alta y modificación de Product2, sin criterio de entrada). Si `SAP_Status_Description__c` no está en `EstadoProductosActivos__mdt` (00, 04, 96, 97, 98 activos), pone `IsActive = false`. **Un producto de competencia creado por el GPV nacería inactivo.** Hay que excluirlo; requiere visto bueno del responsable (automatización existente).
- **`PricebookEntry_Crea_materiales_en_el_Standard`**: crea entrada a 0 € en la tarifa estándar para cada producto nuevo. Decidir si aplica a los de competencia.
- **Reglas de validación de CG sobre Product2** (activas): descripción obligatoria si lo usa la app CG, misma Sales Org que la plantilla, plantilla no editable tras el alta, criterios de jerarquía de producto, fechas de estados. Empezarán a aplicarse cuando los productos tengan plantilla.
- **`ContentDocumentLinkTrigger`**: solo valida enlaces a `Business_Area__c`. No afecta a fotos de productos ni visitas.
- Sin triggers propios sobre Product2 ni Visit. Reglas de validación de Visit: solo las del paquete (fechas y misma Sales Org).

### 3.4 Precios y monedas

- 533 tarifas por cliente (`<nºcliente>OVPE`) con 31.518 entradas, todas en EUR. La tarifa estándar tiene las 445.
- Monedas activas: EUR (corporativa), GBP, PLN.

### 3.5 Consumer Goods Cloud

- Paquetes: `cgcloud` 262.3 y `cgc_sync` 262.1. Las lecciones se basan en 264. **Actualizar es un cambio global; requiere aprobación.**
- Sin configurar: 0 Sales Orgs CG, 0 plantillas de producto, 0 Sync Configs, 0 paquetes de app móvil, 0 RetailStore.
- PSL `LightningRetailExecutionStarterPsl`: 60 licencias, 1 en uso.

### 3.6 Contexto (fuera de productos)

- Licencias Salesforce: 60, 53 en uso. Suficiente para 3 GPV.
- 41 usuarios activos con el perfil "Equipo comercial". Idiomas de usuario: es, en_US, fr.
- Objetos propios: `Business_Area__c`, `Relationship__c`, `OrganizacionCanalSector__c`, `PaymentCondition__c`, `Log_Integration__c`, `OrderIntegrationLog__c`, `RelatedDocument__c`, `Tarea_Soporte_T_cnico__c`.

---

## 4. Diseño propuesto

Orden de evaluación: estándar → declarativo → código.

### 4.1 Visitas creadas sin conexión

- La precarga (REQ-012) y el aviso de no comprobados (REQ-020) no pueden calcularse en el servidor al crear la visita: deben salir de datos ya presentes en el móvil.
- El móvil solo descarga por defecto visitas de −7 a +14 días; la visita anterior a una tienda puede ser más antigua.
- **Propuesta: objeto resumen por tienda y producto**, mantenido en el servidor y sincronizado al móvil, con los últimos valores tomados (precio, facing, rotura, promoción) y un contador de visitas sin comprobar.
  - REQ-012: el móvil precarga desde el resumen.
  - REQ-020: el móvil avisa si el contador ≥ N.
  - REQ-014: el servidor compara con el resumen al recibir la sincronización y envía el email.
  - Un flow lo actualiza al recibir cada visita.

### 4.2 Subida de datos (lecciones 3.6)

- Una visita creada y cerrada sin conexión sube como un único alta con su estado final.
- Las comprobaciones de producto y los productos nuevos van en la misma transacción que la visita y detrás de ella.
- Las automatizaciones de servidor (resumen, alertas) deben funcionar con visitas que llegan ya cerradas.
- Ante cualquier fallo de subida: leer `cgc_sync__Sync_Mobile_App_Log__c` (`Details__c`) antes de tocar código.

### 4.3 Producto de competencia sin conexión (REQ-011, 002, 022)

- La app CG descarga productos pero no los crea de forma estándar: personalización en el Modeler + configuración de subida de Product2.
- El producto debe llegar con plantilla, Sales Org y descripción (regla de validación del paquete), y marcado como competencia (`cgcloud__Competitive_Product__c`).
- Excluir los productos de competencia del flow `Productos_comprueba_estado_productos` (ver 3.3).
- Fotos y email a Marketing (REQ-022) con la sincronización nocturna. El email se lanza cuando llegan las fotos, no al insertar el producto.
- Envío a SAP (REQ-002) tras la llegada del producto.

### 4.4 Captura de datos en la visita (REQ-009, 013, 015, 016, 019)

- Evaluar primero el store check estándar de CG (jobs y preguntas por producto).
- Si no admite fotos, notas y tipo de comprobación por producto: objeto propio "comprobación de producto en visita", hijo de la visita y sincronizado.

### 4.5 Fotos (REQ-010, 017, 018)

- **Sin confirmar:** cómo adjunta fotos la app offline de CG a un registro concreto y qué tamaño soporta la sincronización. Prueba técnica antes de cerrar el diseño.

### 4.6 Escaneo (REQ-008)

- Búsqueda por EAN en los datos del móvil y validación del dígito de control. Si no existe, ofrecer el alta de producto de competencia.
- Riesgo de datos de EAN: ver 3.2.

### 4.7 Resto

| Necesidad | Propuesta |
|---|---|
| Alertas (014, 018, 022) | Flows + email al buzón configurado en Custom Metadata |
| Visibilidad (001) | Cada GPV ve solo sus tiendas: Account Manager de CG / Account Teams / reglas de sharing |
| Tienda y cadena (021) | Cuenta hija con plantilla CG; la cuenta padre también necesita plantilla de la misma Sales Org (lección p. 63) |
| Informes (024) | 2 informes estándar, con la cadena obtenida de la cuenta padre |
| Oportunidades (025/026) | Creación online estándar; sincronizar Opportunity en solo lectura para verlas en la visita |
| Multipaís (004–006) | Sales Org por país con `Language_1..4`; usuarios con idioma alineado (lección 2.7) |

### 4.8 Custom Metadata del proyecto

| Parámetro | Valor inicial |
|---|---|
| Visitas consecutivas para alertas y avisos (REQ-014, REQ-020) | 2 |
| % de variación de precio (REQ-014) | Por definir |
| Buzón de destino de los emails | Por definir |

---

## 5. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| EAN de caja en lugar de EAN-13 | El escaneo no encuentra la mayoría de productos | Dejarlo en el diseño funcional como dependencia de SAP |
| Flow que desactiva productos sin estado SAP | Productos de competencia inactivos | Excluirlos (con visto bueno) |
| Visita creada y cerrada sin conexión | Fallos de subida de la transacción entera | Diseño 4.2 y pruebas específicas |
| Sincronización una vez al día | Alertas y emails con retraso; volumen de fotos en una sola sincronización | Comunicarlo; probar el volumen |
| Paquetes CG 262 frente a 264 | Diferencias con las lecciones | Decidir la actualización con el responsable |
| Fotos en la app offline | Sin confirmar | Prueba técnica |

---

## 6. Siguientes pasos

1. Pruebas técnicas en `validpersan`, cada una con visto bueno:
   - (a) fotos por registro en la app offline de CG;
   - (b) alta de Product2 desde el móvil;
   - (c) store check estándar frente a objeto propio.
2. Decidir con el responsable la actualización de los paquetes CG.
3. Configuración base de CG: Sales Orgs, plantillas de cliente y producto, Sync Config TquilaONE, usuarios móviles (checklist de `docs/lecciones-cg-offline.md`, sección 5).
4. Pendiente de definir: % de variación de precio y buzón de destino.
