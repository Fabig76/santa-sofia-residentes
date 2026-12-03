# Formulario de Residentes — Santa Sofía Club Residencial V.I.S

Sistema público para actualización de datos de residentes y propietarios de Santa Sofía Club Residencial V.I.S.

Arquitectura:
- Frontend estático en GitHub Pages.
- Backend Google Apps Script Web App.
- Base principal en Google Sheets.
- Lookup de matrículas desde Google Sheets nativo de Santa Sofía.
- Interfaz "vidrio" con **tema claro/oscuro** (V31, 12-Nov-2026): botón de tema en el grupo de
  pestañas (o en el encabezado de vigilantes/arrendatario) que alterna Automático → Claro → Oscuro;
  portada con las 4 torres en 3D. Solo visual: `assets/theme.css` + `js/theme.js`.
- **V32 (02-Dic-2026, Apps Script versión 30):** llaveros solo numéricos y únicos, entrega de
  llaveros desde el portal de vigilantes, "Editar registro completo" en admin (sin correo al
  residente) y corrección de las columnas de tags. Detalle en "Llaveros y tags (V32)".

## Estado actual (05-Oct-2026)

| Componente | URL | Estado |
|---|---|---|
| Form público residentes (crear/editar + mudanzas) | https://fabig76.github.io/santa-sofia-residentes/ | ✅ Activo |
| Panel admin | https://fabig76.github.io/santa-sofia-residentes/admin.html | ✅ Activo |
| Portal vigilantes | https://fabig76.github.io/santa-sofia-residentes/vigilantes.html | ✅ Activo |
| Apps Script Web App | `…/AKfycbzMdiAFqUdBuUDc093SdtgxgSggRFoIn30YqRArXpCSaf4rWIGBILQYLXLgpsLStLvyJQ/dev` | ✅ Activo |

**Deploy Email post-envío** (14-Oct-2026, Apps Script Versión 26):
- **Problema detectado:** residentes no recibían email con su N° de formulario tras crear/editar registro. La pantalla muestra "GUÁRDALO en un lugar seguro" pero muchos residentes NO anotaban y perdían el código para siempre (la administración NO puede recuperarlo).
- **Backend V26** — 1 función + 1 endpoint + 1 helper nuevos:
  - `enviarEmailConfirmacionResidente(data, numForm, editMode)`: envía email al titular (`correoProp`) con CC al admin (`santasofia.clubresidencial@gmail.com`). Asunto "Registro creado/actualizado — Santa Sofía Club Residencial V.I.S — N° SS-XXXX". Cuerpo con datos clave + instrucciones para editar.
  - `action=adminBorrarRegistro` (POST con ADMIN_TOKEN): borra fila física del Sheet "Registros" por numForm. Replica el patrón de `adminBorrarReserva` (V22). Necesario para limpiar registros de prueba.
  - `try/catch` email dentro de `submitRecord`: si MailApp falla, registro SIGUE creado y response retorna `emailSent:false, emailWarning:...` sin afectar el contrato existente.
- **Frontend V2.3** — 2 cambios en `js/app.js`:
  - `enviarFormulario()` migra de `fetch` directo a `safePost()` (función que YA existía con retry 1 vez contra cold start MailApp).
  - `mostrarExito()` agrega warning amarillo si `data.pendingEmail` o `data.emailSent===false`: "Si no recibe el email en 5 minutos, verifique su carpeta de spam o contacte a la administración".
- **Seguridad:** numForm sigue siendo credencial de edición — NO se filtra en emails a OTROS titulares. Solo al `correoProp` del propio registro.
- **Pruebas F7 (14-Oct-2026 20:13 COL):** 4 tests pasaron:
  - POST `submit` TEST-2000 editMode=true → ok:true, emailSent:true
  - POST `submit` apto=9996 (creación) → ok:true, numForm=SS-0104, emailSent:true
  - POST `submit` correoInválido → rechazado "Correo del titular inválido" (regex L671)
  - `lookup(TEST-2000, 2000)` → ok:true (sin cambios)
- **Registros de prueba NO borrados** (decisión operador 14-Oct-2026 20:30 COL): SS-0103 (fila 105) y SS-0104 (fila 106) quedan en el Sheet como evidencia de la prueba. El endpoint `adminBorrarRegistro` queda desplegado para limpiezas futuras.
- **Spec:** `docs/spec-email-post-envio.md` (332 líneas, decisiones D1-D8, 10 secciones, riesgos + mitigaciones).
- **md5 finales:**
  - `apps-script/Codigo.gs`: `65dc77187c2baf5377d0276fe55a5743` (2601 líneas, +93 vs V25)
  - `js/app.js`: `2c3022e88313047a93385d716dd95f04` (1336 líneas, +4 vs V25)
  - `docs/spec-email-post-envio.md`: nuevo

**Deploy módulo Mudanzas v1.0** (05-Oct-2026, Apps Script Versión 17):
- **Backend V17** — 5 endpoints nuevos:
  - `?action=verificarPropietario` (GET): valida SS-XXXX + apto + cédula del propietario (mismas 3 firmas que Cerro Azul).
  - `?action=dispMudanzas` (GET): devuelve slots disponibles por par de torres (OPCIÓN B: Naranja+Amarilla y Verde+Azul comparten ascensor).
  - `?action=misReservas` (GET): lista todas las reservas del numForm/apto (Confirmadas + Canceladas).
  - `action=reservarMudanza` (POST): crea reserva con bloqueo por par (LockService.getScriptLock).
  - `action=cancelarMudanza` (POST): cancela una reserva del numForm/apto (hasta 12 h antes del inicio).
- **Frontend V2.2** — Nueva pestaña "Agendar mudanza" con 4 vistas:
  - Vista 1: Login (verifica propietario).
  - Vista 2: Formulario (tipo, torre, fecha+horario, datos adicionales).
  - Vista 3: Confirmación (muestra ID Reserva + botones "Hacer otra" / "Ver mis reservas").
  - Vista 4: Mis reservas (lista todas, permite cancelar Confirmadas).
- **Sheet nueva pestaña "Mudanzas"** — 22 columnas (A..V: 19 del módulo V17 + Realizada, Fecha Check, Vigilante del módulo de vigilancia), creada idempotentemente al primer uso.
- **Reglas:** 4 tipos de mudanza (`Salida`, `Ingreso`, `Salida de elementos`, `Ingreso de elementos` — los 2 últimos desde V29), 1 día calendario de anticipación (se puede reservar desde mañana), cancelación hasta 12 h antes del inicio, slots L-V (08-10,10-12,13-15,15-17), sábado (08-10,10-12), domingo no hay servicio.
- **OPCIÓN B** — Las 4 torres (Naranja, Amarilla, Verde, Azul) están agrupadas en 2 pares que comparten ascensor: Naranja+Amarilla, Verde+Azul. Un slot ocupado en una torre bloquea el mismo slot en la otra torre del par.

**Deploy Admin v2.0** (05-Oct-2026, Apps Script Versión 18):
- **Backend V18** — 1 endpoint nuevo:
  - `?action=adminListarReservasMudanzas` (GET con ADMIN_TOKEN): lista TODAS las reservas con filtros opcionales: estado, torre, proxDias. Reusa funciones del V17 (getMudanzasSheet, normalizarHora, formatDateOnly).
- **Frontend admin.html refactorizado** — 2 tabs (patrón Cerro Azul, SIN Salón Social porque no aplica a Santa Sofía):
  - Tab "👥 Residentes" — secciones existentes envueltas (buscar/resumen/tags/llaves/historial, sin cambios funcionales).
  - Tab "📦 Mudanzas" (NUEVO) — lista con filtros: estado (Confirmada/Cancelada/Todas, default Confirmada), torre (Naranja/Amarilla/Verde/Azul/Todas), proxDias (1-60, default 8). Tabla con todas las reservas.
- **js/admin.js** — agregadas: navResidentes, navMudanzas, cargarMudanzasList, renderMudanzasTable, apiGet, fetchJson (local, replica del patrón módulo mudanzas). El adminListarReservasMudanzen funciona con retry por cold start MailApp.
- Admin solo ve (NO cancela desde admin — eso lo hace el residente).

**Deploy Vigilantes v2.0** (05-Oct-2026, Apps Script Versión 20):
- **Backend V20** — 2 endpoints nuevos:
  - `?action=vigilanteVerMudanzas` (GET con VIGILANTES_TOKEN): lista mudanzas por fecha (opcional). Si sin fecha → muestra Confirmadas futuras + Canceladas recientes (últimos 30 días).
  - `action=vigilanteCheckMudanza` (POST con VIGILANTES_TOKEN): registra check-in del vigilante (Sí/No realizada + LockService para evitar race conditions).
- **Sheet "Mudanzas" expandido de 19 → 22 columnas** (auto-expansión al primer hit via getMudanzasSheet()):
  - Col 20 (T): Realizada (Sí/No)
  - Col 21 (U): Fecha Check
  - Col 22 (V): Vigilante
- **Frontend vigilantes.html refactorizado** — sección "📦 Mudanzas programadas" agregada debajo del buscador de residentes:
  - Input fecha + botón "🔄 Buscar por fecha"
  - Botón "Ver todas (futuras + canceladas recientes)" (lista sin filtro de fecha)
  - Cards con: ID, Fecha, Horario, Torre, Tipo, Apto, Propietario, Estado
  - Si NO hay check: input nombre del vigilante + botones "✅ Sí realizada" / "❌ No realizada"
  - Si YA hay check: muestra "Check: Sí/No por [vigilante] ([fecha])"
- **Banner actualizado**: "consultar residentes Y registrar check-in de mudanzas" (antes: "SOLO CONSULTA").
- **js/vigilantes.js** — agregadas: showAlertMud, cargarMudanzas, renderMudanzas, checkIn, apiGet, safePost (retry 1 vez para cold start MailApp).

**Auditoría de seguridad + Fixes** (05-Oct-2026, Apps Script Versión 21):
- **Auditoría F11** — 2 bugs reales corregidos + 1 falso positivo (reporte: `docs/auditoria-f11-completa.md`):
  - 🔴 B1 XSS: campos del Sheet renderizados sin escapeHtml → fix `escapeHtml()` en app.js + `esc()` en admin.js
  - 🟠 B2 DoS: sin validación de longitud → fix substring/límites en backend (empresa 100, placa 20, obs 500)
- **Deploy V21** (04-Oct-2026 21:29) — Fix #3 (validación de longitudes) activo en producción, verificado con 8 tests (todos pasaron).
- **TEST-2000** — apto de prueba permanente verificado (fila 45 Sheet Registros, YURY APTO DE PRUEBAS, CC 1094923637).

- **Deploy V22** — endpoint de borrado de reservas (05-Oct-2026):
  - **Backend V22** — 1 endpoint nuevo:
    - `action=adminBorrarReserva` (POST con ADMIN_TOKEN): borra la fila física de una reserva por su ID (MD-XXXX). Solo admin, con LockService.
  - **Motivo:** limpiar 6 reservas de prueba (MD-0001..MD-0006) que quedaron cargadas en el Sheet tras las pruebas E2E y aparecían en admin/vigilantes como mudanzas reales.
  - **Resultado:** Sheet "Mudanzas" quedó limpio (0 reservas). Los portales admin y vigilantes ya no muestran mudanzas de prueba.
  - El endpoint queda permanente para futuras limpiezas sin tocar el Sheet a mano.

**Portal de Arrendatarios** (05-Oct-2026, Apps Script V23):
- **Backend V23** — 1 helper + 5 endpoints nuevos:
  - `?action=getEstadoResidente&apto=X` (GET): decide 3 caminos (no existe / vacío / con datos). NO expone numForm/nombres/propietario (BUGFIX-018 aplicado desde el inicio).
  - `?action=verificarResidente&apto=X&cc=Y` (GET): valida CC contra slots 1-4 de residentes.
  - `action=registrarResidente` (POST con LockService): auto-registro cuando TODOS los slots están vacíos. Preserva numForm del propietario.
  - `action=actualizarResidente` (POST con LockService): edita solo el slot N del residente identificado por CC.
  - `action=clearResidente` (POST con LockService + Logger.log): limpia secciones 5/5.1/6/7/9/10 (incluye vehículos 3-4 y mascotas 3-4). SOLO el propietario (CC contra v[6]).
- **Frontend** — `arrendatario.html` (6 vistas) + `js/arrendatario.js` (STATE + 5 flujos) + `assets/arrendatario.css` + `js/clear-residente.js` (zona de borrado en index.html modo edición).
- **Pestaña en index.html** — "Portal Arrendatario" (única mención de "arrendatario"; el portal se llama "Portal del Residente" internamente).
- **Lógica idéntica a Cerro Azul** (`residente.html`): el portal funciona para Propietario/Tenedor/Arrendatario, pero solo el residente (slots 1-4) entra con su CC; el propietario usa el flujo "EDITAR MI REGISTRO" del index.html.
- **Auth por apto + CC** (sin password). CC debe matchear un slot de residente.
- **Spec:** `docs/spec-arrendatarios.md`.

**BUGFIX-017 (05-Oct-2026, Apps Script V24)** — numForm NUNCA en respuestas a no autenticados:
- **Vulnerabilidad (CRÍTICA)**: `submitRecord` modo creación filtraba el numForm del registro EXISTENTE a no autenticados (vector de ataque: crear para apto X → recibe numForm → con numForm+apto edita registro completo).
- **Fix V24**: mensaje de error de duplicado ya NO incluye numForm. `registrarResidente` ya NO devuelve numForm del propietario.
- **Violaba Ley 1581/2012** (datos personales a terceros).
- Equivalente a BUGFIX-017 de Cerro Azul.


**Deploy v2.1** (16-Sep-2026, Versión 15 Apps Script + commit `9ee4a12`):
- **Backend v1.9** (Versión 15, Apps Script) — Sección 3 "Autorización parqueadero a tercero" reescrita: pasa de 3 inputs simples (Nombre/Apto/Celular) a **2 filas × 6 inputs** (N°Parqueadero texto libre / Tipo Moto o Carro / Placa autorizado / Nombre / Apto / Celular). Sheet Registros expandido de 191 → 203 columnas (12 nuevas v[191-202]).
- **Frontend v2.1** (commit `9ee4a12`) — Fix estético de la sección 3: asteriscos rojos quitados (la sección es totalmente opcional, hay residentes que no autorizan parqueadero a nadie), labels acortados para 1 línea, grid uniforme de 6 columnas (115px cada una), inputs/selects a 38px de alto fijo, padding más generoso, texto de ayuda en itálica bajo cada fila.
- Caso de uso: dueño con parqueadero de carro + parqueadero de moto alquila ambos a inquilinos distintos porque su inquilino no tiene vehículos.
- Compat hacia atrás: registros viejos con datos legacy v[21-23] se cargan en FILA 1 con N°Parq/Tipo/Placa vacíos.
- Ver `docs/SESIONES.md` secciones "v1.9 — Sección 3 v2.0" y "v2.1 — Fix estético sección 3".

## Datos del proyecto

Fuente oficial: RUT Santa Sofía subido a Drive.
- Archivo RUT oficial: https://drive.google.com/file/d/1cyS7kGSVn2LRUzFuAPIDD78Fk4o7A-PJ/view?usp=drive_link
- ID: `1cyS7kGSVn2LRUzFuAPIDD78Fk4o7A-PJ`

- Razón social: Santa Sofía Club Residencial V.I.S
- NIT: 901142051-3
- Dirección: CR 27 # 44-25, Armenia, Quindío
- Correo administración: santasofia.clubresidencial@gmail.com
- Prefijo formularios: SS-0001, SS-0002, ...
- Prefijo motes de reservas: MD-0001, MD-0002, ...

## Sheets

- Sheet principal de respuestas: https://docs.google.com/spreadsheets/d/1xL359rDrhb3_qbhY-tm2MfPXKBqbAehC3zWzsMv1PUo/edit
  · Pestañas: Registros (203 cols), Entregas (auto-creada), Mudanzas (22 cols, auto-creada desde V17)
- Sheet nativo de matrículas lookup: https://docs.google.com/spreadsheets/d/1qEnC5BCRags2r_RHQiB0LjK6Or1rx31Gvopr22-n12w/edit
  · Pestañas: Resumen y Matrículas, Apartamentos, Parqueaderos

## Regla para matrículas no disponibles

Si el lookup encuentra una matrícula válida, el formulario la autocompleta.

Si la matrícula está vacía, pendiente, contiene `X`/`XXXX`, es ambigua o no aparece:
- El residente puede seguir llenando el formulario.
- El campo de matrícula queda obligatorio.
- Se muestra aviso de que la administración no la tiene disponible.
- El residente debe escribirla manualmente según escritura, certificado de tradición o documento de propiedad.
- En el Sheet principal se marca `Requiere Revisión Matrículas = Sí`.

## Módulo de Agendamiento de Mudanzas

Los residentes pueden reservar el ascensor de mudanzas desde la pestaña "Agendar mudanza" en el formulario principal.

**Requisitos:**
- Tener un SS-XXXX activo (haber enviado al menos el formulario de residentes una vez).
- Ser el propietario del inmueble o el encargado autorizado (la cédula del propietario debe coincidir).
- Reservar con al menos 1 día calendario de anticipación (desde el día siguiente).

**Tipos de mudanza (4, desde Apps Script V29 del 12-Nov-2026):**

| Texto visible del radio | Valor interno (col D) | Descripción obligatoria |
|---|---|---|
| **Salida** del arrendatario actual | `Salida` | No (Observaciones opcional) |
| **Ingreso** del nuevo arrendatario | `Ingreso` | No (Observaciones opcional) |
| **Salida** únicamente de elementos | `Salida de elementos` | Sí, en el campo Observaciones |
| **Ingreso** únicamente de elementos | `Ingreso de elementos` | Sí, en el campo Observaciones |

- Al marcar un tipo de elementos aparece un aviso en la sección "1 Tipo de autorización" que pide escribir los elementos autorizados en Observaciones (sección 4 "Datos adicionales").
- El navegador bloquea el envío si Observaciones va vacío en un tipo de elementos. El backend **no** lo valida: si llega vacío, se guarda y la portería ve "(no indicados — consultar a la administración)" en rojo.
- Los elementos se guardan en la columna Observaciones (col P), que ya existía: **no hay columna nueva** (la pestaña sigue con 22 columnas).
- Portería (`vigilantes.html`) muestra el bloque "📦 Elementos autorizados:" y el panel admin muestra la descripción bajo el tipo, **solo** en los tipos de elementos. Las reservas `Salida`/`Ingreso` no cambian de aspecto.
- Correos de confirmación: el tipo sale con etiqueta legible (`etiquetaTipoMudanza()`) y, solo en tipos de elementos, una línea "Elementos: …". Los correos de `Salida`/`Ingreso` no cambian.
- Spec: `docs/spec-mudanzas-tipos-elementos-v29b.md`.

**Ascensores disponibles:**
- 4 torres (Naranja, Amarilla, Verde, Azul), agrupadas en 2 pares que comparten ascensor:
  - Par 1: Naranja + Amarilla (mismo ascensor).
  - Par 2: Verde + Azul (mismo ascensor).
- Solo el ascensor "A" de cada par está habilitado para mudanzas; el "B" está bloqueado.

**Slots disponibles:**
- Lunes a viernes: 08:00-10:00, 10:00-12:00, 13:00-15:00, 15:00-17:00 (4 slots).
- Sábado: 08:00-10:00, 10:00-12:00 (2 slots, solo mañana).
- Domingo y festivos: no hay servicio.

**Cancelación:**
- Permitida hasta 12 horas antes del inicio de la mudanza.
- Vista "Mis reservas" muestra todas las reservas del residente (Confirmadas + Canceladas).
- Click "✕ Cancelar reserva" en una reserva Confirmada para cancelarla.

## Llaveros y tags (V32)

**Llaveros peatonales** (son del propietario, no se devuelven):
- Solo números (`15`, `16`, `230`); `007` cuenta como `7`. Un número registrado en un apartamento
  no se puede registrar en otro.
- **Administración** (`admin.html`): edita la lista completa del apto (sirve para corregir).
- **Vigilantes** (`vigilantes.html`): al consultar un apto ven sus llaveros y registran entregas
  nuevas con su nombre (y opcionalmente quién recibe). Solo agregan; no quitan.
- Todo queda en la pestaña **Entregas** (filas "Llaveros Asignar"; columna J dice quién registró).

**Tags vehiculares** (solo la administración):
- Se asignan por vehículo en `admin.html`; cada vehículo tiene botón "↩ Devolver". Un tag
  devuelto no se puede reutilizar. Para corregir un tag mal escrito, escribir el correcto y guardar.
- Los residentes ven el "N° Tag" de solo lectura; el backend ignora lo que manden y conserva el
  tag por placa. Si un residente quita un vehículo con tag, el tag queda como devuelto.
- Las columnas de tags se toman **solo** de `TAG_SLOTS` en `Codigo.gs` (V1-V4, M1-M4).

**Edición desde administración:** botón "✏️ Editar registro completo" en el resumen del apto.
Abre el formulario ya cargado; al guardar no se envía correo al residente y queda "Registro Editado"
en el historial.

**Pruebas del backend:** `TZ=America/Bogota node tests/test-backend-v32.js apps-script/Codigo.gs`
(36 pruebas con un simulador de Apps Script y datos ficticios).

## Documentación

- `docs/GUIA-PROYECTO-SANTA-SOFIA.md` — guía completa del proyecto (1337 líneas)
- `docs/SESIONES.md` — bitácora cronológica de fixes y eventos relevantes (V32: llaveros, tags y edición admin)
- `docs/spec-mudanzas.md` — spec del módulo de mudanzas (683 líneas, OPCIÓN B)
- `docs/spec-mudanzas-tipos-elementos-v29b.md` — spec de los 4 tipos de mudanza, incluidos
  "Salida de elementos" e "Ingreso de elementos" (V29, 616 líneas)
- `docs/auditoria-f5-mudanzas.md` — auditoría del frontend mudanzas (F5)
- `docs/spec-admin-mudanzas.md` — spec del admin v2.0 con tab Mudanzas (F9)
- `docs/spec-vigilantes-mudanzas.md` — spec del vigilantes v2.0 con sección Mudanzas (F10)
- `docs/auditoria-f11-completa.md` — reporte de auditoría de seguridad + fixes aplicados
- `manual-residentes.html` — manual de uso para residentes

## Nota sobre `apps-script/Codigo.gs`

El archivo `apps-script/Codigo.gs` en el repo local tiene cambios sin commitear y contiene el `ADMIN_TOKEN`. NO se commitea al repo público por seguridad. Ver `docs/SESIONES.md` sección "Estado del archivo `apps-script/Codigo.gs` local" para detalle completo.