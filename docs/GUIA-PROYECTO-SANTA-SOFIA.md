# GUÍA DEL PROYECTO — Santa Sofía Residentes

Última actualización: 16-Sep-2026 (deploy v2.1 — sección 3 v2.0 + fix estético)

Histórico de actualizaciones:
- 14-Sep-2026 (auditoría integral + fix adminLookup "placas", deploy Versión 9)
- 15-Sep-2026 (migración /exec → /dev, deploy v1.8b Versión 14)
- 16-Sep-2026 (sección 3 v2.0 backend v1.9 Versión 15 + frontend v2.1 fix estético)

---

## 1. Objetivo

Implementar para Santa Sofía Club Residencial V.I.S el mismo patrón funcional usado en Cerro Azul:
- Página pública con formulario de residentes (HTML/CSS/JS en GitHub Pages)
- Backend Apps Script (Web App deployado)
- Base de datos en Google Sheets (203 columnas: 191 v1.7 + 12 v2.0 sección 3)
- **NUEVO**: Panel admin privado para gestión de llaveros/tags (admin.html)

---

## 2. Datos oficiales usados

Fuente: RUT oficial Santa Sofía subido a Drive por el usuario.

- Archivo RUT oficial: https://drive.google.com/file/d/1cyS7kGSVn2LRUzFuAPIDD78Fk4o7A-PJ/view?usp=drive_link
- ID: `1cyS7kGSVn2LRUzFuAPIDD78Fk4o7A-PJ`

- Razón social: Santa Sofía Club Residencial V.I.S
- NIT: 901142051-3
- Dirección: CR 27 # 44-25, Armenia, Quindío
- Correo: santasofia.clubresidencial@gmail.com
- Prefijo de formulario: SS-0001

---

## 3. Carpeta Drive del proyecto

https://drive.google.com/drive/folders/1GHR3HITyjPlIFbGrEYZWVAuMewdSzxF7

---

## 4. Sheets

- **Sheet principal de respuestas**:
  https://docs.google.com/spreadsheets/d/1xL359rDrhb3_qbhY-tm2MfPXKBqbAehC3zWzsMv1PUo/edit
  Pestañas: `Registros` (203 cols desde v2.0 — 191 base + 12 sección 3), `Maestros`
- **Sheet nativo de matrículas para lookup**:
  https://docs.google.com/spreadsheets/d/1qEnC5BCRags2r_RHQiB0LjK6Or1rx31Gvopr22-n12w/edit
  Pestañas: `Resumen y Matrículas`, `Apartamentos`, `Parqueaderos`
- **Hoja `Entregas`** (se crea automáticamente al primer uso desde admin.html):
  Estructura (v1.8b): Fecha, Tipo (`Llaveros Asignar` / `Llaveros Devolver` / `Tag Asignar` / `Tag Reasignar` / `Tag Devolver`), N° Formulario, N° Apto, Llaveros (texto: "K-001, K-002, K-003"), Tags (texto: "PFM367=T-001; EJP61H=T-002"), Placas Asignadas con Tag, Placas Devueltas con Tag, Observaciones, Admin

---

## 5. Resultado cruce de matrículas

- Total unidades: 462
- Apartamentos: 228 totales, 228 con matrícula buena (100%)
- Parqueaderos: 229 totales, 229 con matrícula buena (100%)
- Ambiguas resueltas: 1 (Moto 60 = 280-226117, confirmada desde archivo Bienes V1)
- Archivo Bienes V1: https://drive.google.com/file/d/1Vj_mnEwUf4nvQ1xDPxe0xd1AWtCs5gNY

---

## 6. Regla funcional para matrículas no disponibles

Si la administración tiene matrícula válida:
- El formulario la autocompleta automáticamente.
- El residente puede editarla si no coincide.

Si la administración no tiene matrícula, aparece con XXXX, está vacía, es ambigua o no se encuentra:
- El formulario NO impide seguir llenando.
- El campo queda obligatorio.
- Se muestra aviso amarillo:
  "La administración no tiene disponible la matrícula inmobiliaria de esta unidad. Por favor escríbala manualmente según su escritura, certificado de tradición o documento de propiedad."
- Si intenta enviar sin escribirla, se bloquea el envío.
- En la respuesta se marca `Requiere Revisión Matrículas = Sí`.
- Se agrega observación: "Matrícula no disponible en base administrativa; digitada manualmente por el residente."

---

## 7. Diferenciación carro vs moto (crítico)

El Sheet nativo tiene 68 números compartidos entre carro y moto (ejemplo: `Carro 109` y `Moto 109` son matrículas distintas). El Sheet mantiene UN solo registro por número por tipo, diferenciado por la columna B (Tipo).

Frontend autocompleta correctamente cuando el residente escribe `Carro 109` o `Moto 109`. Si escribe solo `109`, el sistema NO puede resolver y marca `requiereManual=true` (correcto, necesita tipo).

### Parqueadero opcional (14-Sep-2026)

Algunos apartamentos NO tienen parqueadero asignado (ni carro ni moto). El formulario permite dejar los campos de parqueadero 1 y 2 vacíos. Regla de validación:

- Si deja vacíos tanto "Tipo" como "N° de celda", el envío continúa (apto sin parqueadero).
- Si llena solo uno de los dos (tipo sin celda, o celda sin tipo), se bloquea pidiendo completar el otro.
- La matrícula del parqueadero sigue autocompletándose por lookup cuando hay tipo + celda válidos.

---

## 8. Archivos del proyecto

### Frontend (en repo público GitHub)

- `index.html`: formulario público (12 secciones).
- `admin.html`: panel admin para llaveros/tags (noindex, nofollow).
- `assets/styles.css`: estilos.
- `assets/logo.png`: logo Santa Sofía.
- `js/app.js`: lógica del formulario público (validaciones, lookup, envío).
- `js/admin.js`: lógica del panel admin (búsqueda, asignar, devolver).

### Backend (NO commiteado al repo)

- `apps-script/Codigo.gs`: backend Apps Script con token admin hardcodeado. NO se commitea al repo público por seguridad.

### Documentación

- `docs/GUIA-PROYECTO-SANTA-SOFIA.md`: este archivo.
- `README.md`: descripción breve del repo.

---

## 9. Portal público (formulario para residentes)

URL: https://fabig76.github.io/santa-sofia-residentes/

12 secciones visibles para el residente:
- 0 Encabezado (datos del conjunto readonly)
- 1 Datos del propietario
- 2 Datos del encargado o administrador del inmueble (si aplica)
### Sección 3 — Autorización parqueadero a tercero (v2.0 desde 16-Sep-2026)

Sección TOTALMENTE OPCIONAL (no tiene asterisco rojo). Si el residente NO autoriza parqueadero a nadie, deja ambas filas vacías. Si autoriza, completa los 6 campos de la fila correspondiente.

**Caso de uso**: dueño con parqueadero de carro + parqueadero de moto alquila ambos a inquilinos distintos porque su inquilino no tiene vehículos y los renta por separado.

**Estructura (2 filas × 6 inputs cada una):**

| Campo | Tipo | Obligatorio (si la fila se usa) | Notas |
|---|---|---|---|
| N° Parqueadero | texto libre | sí | Mismo número que el residente puso en sección 1 `parq{1-4}Celda` (ej: "Carro 119", "Moto 34") |
| Tipo | select Moto/Carro | sí | Determina qué tipo de vehículo ocupa el parqueadero |
| Placa autorizado | texto libre | NO (opcional) | Placa del vehículo del TERCERO autorizado (no del dueño) |
| Nombre autorizado | texto libre | sí | Nombre del tercero |
| Apto N° | texto libre | sí | Apto del tercero |
| Celular | texto libre | sí | Celular del tercero |

**Reglas de validación:**
- Fila completamente vacía → OK, no se envía autorización
- Fila con al menos un campo → el resto (excepto Placa) debe estar lleno
- Backend (Codigo.gs v1.9) lanza error descriptivo si la fila está incompleta

**Compatibilidad hacia atrás:**
- Registros viejos con datos en `v[21-23]` (legacy Nombre/Apto/Celular): al editar se cargan en FILA 1 con N°Parq/Tipo/Placa vacíos
- Registros nuevos: se guardan en `v[191-202]`; eco legacy automático en `v[21-23]` = fila 1

**Fix estético v2.1** (commit `9ee4a12`, mismo día):
- Asteriscos rojos quitados (la sección es opcional)
- Labels acortados para 1 línea
- Grid uniforme de 6 columnas (115px cada una)
- Inputs/selects a 38px de alto fijo
- Padding más generoso (18px)
- Texto de ayuda en itálica bajo cada fila

**Columnas Sheet Registros (v2.0):**
- v[21-23] legacy: parqTerNom, parqTerApto, parqTerCel (preservados)
- v[191-196] nuevos fila 1: parqTer1{Parq, Tipo, Placa, Nom, Apto, Cel}
- v[197-202] nuevos fila 2: parqTer2{Parq, Tipo, Placa, Nom, Apto, Cel}
- 4 Inmobiliaria y/o representante del propietario (si aplica)
- 5 Datos de los residentes del apartamento (mayores de edad, hasta 4)
- 5.1 Menores de edad (hasta 4)
- 6 Vehículos y motos (hasta 4 vehículos + 4 motos)
- 7 Bicicletas (máx. 2)
- **~~8 Control de entrega de llaveros y tags~~** — ELIMINADA del form público el 8-Sep-2026 (commit 98f3d38). La numeración queda con hueco visible `7 → 9` por decisión arquitectónica (la gestión de llaveros/tags se hace desde el panel admin `admin.html`). Decisión documentada; NO se va a renumerar.
- 9 Mascotas / Animales de compañía (Decreto 768/2025, hasta 4)
- 10 Contactos en caso de urgencia (hasta 2)
- 11 Autorización de tratamiento de datos (Ley 1581/2012) + firma

Flujo del residente:
1. Llena sus datos
2. Backend hace lookup de matrícula del apto en tiempo real
3. Llena mascotas y contactos de emergencia
4. Acepta la autorización de datos
5. Firma (nombre + cédula)
6. Click en "Enviar formulario"
7. Backend crea fila en Sheet con N° Formulario correlativo (SS-XXXX)
8. Pantalla de éxito muestra el N° Formulario (debe guardarlo para editar después)

---

## 10. Panel admin (admin.html) — Gestión de llaveros y tags

URL: https://fabig76.github.io/santa-sofia-residentes/admin.html

**Propósito**: La administración registra la entrega y devolución de dispositivos (llaveros electrónicos y tags de vehículos) DESPUÉS de que el residente haya enviado su formulario. Usa los vehículos ya registrados por el residente como referencia.

**Características**:
- Página `noindex, nofollow` (no aparece en Google)
- Acceso restringido por token compartido (`ADMIN_TOKEN` en `js/admin.js` y `Codigo.gs`)
- Banner visual: "Esta página es solo para personal administrativo y de vigilancia. No compartir el enlace."

### Flujo del administrador

#### Paso 1: Buscar apartamento

1. Ingresar el N° de apartamento del residente
2. Click en "🔍 Buscar apartamento"
3. El sistema llama a `?action=adminLookup&token=X&apto=Y`
4. El backend devuelve:
   - Datos del titular (nombre, cédula, correo, celular, N° Formulario)
   - Placas registradas del apartamento (vehículos + motos que el residente llenó en el formulario)
   - Última asignación/devolución si existe (de la hoja `Entregas`)

#### Paso 2: Ver vehículos del residente

El panel muestra una sección "Placas registradas en este apartamento" con cada vehículo/moto como una fila con:
- Checkbox para seleccionar a qué placas se les entrega el tag
- Información: tipo (Vehículo/Moto), marca, clase, color, placa, modelo, tag

Si el apartamento NO tiene vehículos registrados, el panel muestra:
> "Este apartamento no tiene vehículos ni motos registrados. Verifique con el residente que el formulario principal esté completado."

#### Paso 3: Registrar entrega

1. Ingresar cantidad de llaveros físicos a entregar (default 0)
2. Ingresar cantidad de tags de vehículo a entregar (default 0)
3. Seleccionar con checkbox las placas a las que se les entrega tag
4. (Opcional) Ingresar observaciones: ej. "se entregan 2 llaveros y 1 tag para vehículo"
5. Click en "✅ Registrar entrega"
6. El sistema llama a `?action=asignarDispositivos&...` con:
   ```
   token, numForm, apto, llaveros, tags, placas[], obs
   ```
7. Backend escribe fila en hoja `Entregas` con:
   - Fecha actual
   - Tipo: "Entrega"
   - Llaveros, Tags, Placas Asignadas (separadas por coma)
   - Observaciones
8. Confirmación: "Entrega registrada."

#### Paso 4: Registrar devolución

1. (Requiere haber hecho al menos una asignación previa)
2. Click en "↩ Marcar devolución"
3. El sistema consulta las placas asignadas actualmente
4. Ingresar llaveros devueltos, tags devueltos, observaciones
5. Confirma

Backend escribe fila en hoja `Entregas` con:
- Fecha actual
- Tipo: "Devolucion"
- Llaveros, Tags devueltos
- Observaciones

### Ejemplo visual del flujo

```
┌─────────────────────────────────────────────────┐
│  🔒 Acceso restringido                          │
│  Esta página es solo para personal             │
│  administrativo y de vigilancia.                │
│  No compartir el enlace.                        │
│                                                  │
│  Paso 1 — Buscar apartamento                    │
│  N° de apartamento: [311]                       │
│  [🔍 Buscar apartamento]                        │
└─────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────┐
│  Datos del titular                               │
│  Titular:        Yazmin Rocha Calderón          │
│  Cédula:         36178031                        │
│  Correo:         yazroca4@yahoo.es              │
│  Celular:        3132011314                      │
│  N° Formulario:  SS-0001                        │
│                                                  │
│  Placas registradas en este apartamento         │
│  (vacío si el residente no llenó vehículos)    │
│                                                  │
│  [  ] Vehículo Megane 1 sedan PFM367 2008      │
│  [  ] Moto      hero - hunk     EJP61H 2026    │
│                                                  │
│  Llaveros físicos: [2]  Tags de vehículo: [1]  │
│  Observaciones:    se entregan 2 llaveros...    │
│                                                  │
│  [✅ Registrar entrega]   [↩ Marcar devolución] │
└─────────────────────────────────────────────────┘
```

### Endpoints backend del panel admin

Todos requieren `ADMIN_TOKEN` (comparado server-side):

| Endpoint | Método | Descripción |
|---|---|---|
| `?action=adminLookup&token=X&apto=Y` | GET | Busca apto, devuelve titular + placas + última asignación |
| `?action=asignarDispositivos&...` | POST | Registra entrega, escribe fila en hoja `Entregas` |
| `?action=devolverDispositivos&...` | POST | Registra devolución, escribe fila en hoja `Entregas` |

Si token inválido: `{"ok":false,"error":"Token invalido."}`

---

## 10.1 Portal de vigilantes (vigilantes.html) — Solo consulta

URL: https://fabig76.github.io/santa-sofia-residentes/vigilantes.html

**Propósito**: El personal de vigilancia consulta quién vive en cada apartamento **sin ver datos personales** (cédula, correo, celular, datos del propietario).

**Datos que SÍ muestra**:
- N° de apartamento
- Residentes (mayores de edad): nombre + parentesco
- Menores de edad: nombre + edad + parentesco
- Vehículos y motos: marca, color, modelo, placa
- Parqueaderos: celda (ej: "Carro 119") + matrícula
- Mascotas: tipo, nombre, raza, color, sexo, fecha última vacuna

**Datos que NO muestra (privacidad)**:
- Datos del propietario (nombre, cédula, correo, celular)
- Datos del encargado o administrador del inmueble
- Datos del tercero autorizado a usar parqueadero
- Datos de la inmobiliaria
- Datos de contacto de emergencia
- Datos de autorización de datos
- Datos de firma
- Hash dedupe

**Características**:
- Página `noindex, nofollow` (no aparece en Google)
- Acceso restringido por token separado (`VIGILANTES_TOKEN` en `js/vigilantes.js` y `Codigo.gs`)
- Banner: "Acceso solo para personal de vigilancia. Esta página es de SOLO CONSULTA."
- NO tiene inputs de escritura ni modificación: solo el campo de búsqueda y un botón de consultar

### Flujo del vigilante

1. Ingresa el N° de apartamento en el campo de búsqueda
2. Click en "🔍 Consultar"
3. El sistema llama a `?action=vigilantesLookup&token=X&apto=Y`
4. El backend devuelve SOLO los datos visibles (filtrados server-side)
5. La página muestra las 5 secciones: Residentes, Menores, Vehículos, Parqueaderos, Mascotas

### Endpoint backend del portal vigilantes

| Endpoint | Método | Descripción |
|---|---|---|
| `?action=vigilantesLookup&token=X&apto=Y` | GET | Devuelve SOLO datos visibles para vigilancia |

Si token inválido: `{"ok":false,"error":"Token invalido."}`

### Ejemplo visual del flujo

```
┌─────────────────────────────────────────────────┐
│  👮 Acceso solo para personal de vigilancia     │
│  Esta página es de SOLO CONSULTA.               │
│  Use esta información únicamente para            │
│  identificar residentes en portería.            │
│                                                  │
│  Buscar apartamento                              │
│  N° de apartamento: [311]                       │
│  [🔍 Consultar]                                  │
└─────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────┐
│  Apartamento 311                                 │
│  2 personas · 2 vehículos · 1 parqueadero · 1 mascota│
│                                                  │
│  👥 Residentes (mayores de edad) 2               │
│  ┌─────────────────────────────────────────┐    │
│  │ Fandry Johanna Muñoz Laguna    esposa    │    │
│  │ Pablo Mauricio Borja Pimiento  esposo    │    │
│  └─────────────────────────────────────────┘    │
│                                                  │
│  👶 Menores de edad 0                            │
│  (No hay menores registrados en este apartamento)│
│                                                  │
│  🚗 Vehículos y motos 2                          │
│  ┌─────────────────────────────────────────┐    │
│  │ 🚗 Megane 1 - sedan                      │    │
│  │    gris perla · 2008 · PFM367           │    │
│  │ 🏍️ hero - hunk 160r                    │    │
│  │    negro mate · 2026 · EJP61H           │    │
│  └─────────────────────────────────────────┘    │
│                                                  │
│  🅿️ Parqueaderos 1                              │
│  ┌─────────────────────────────────────────┐    │
│  │ Carro 119      280-215020               │    │
│  └─────────────────────────────────────────┘    │
│                                                  │
│  🐾 Mascotas 1                                   │
│  ┌─────────────────────────────────────────┐    │
│  │ 🐕 Perro Max                            │    │
│  │    Labrador · dorado · Macho            │    │
│  │    vacuna: 2026-01-15                   │    │
│  └─────────────────────────────────────────┘    │
└─────────────────────────────────────────────────┘
```

### Privacidad: por qué se usan dos tokens separados

El `ADMIN_TOKEN` da acceso completo (incluye datos personales del titular y permite escribir/modificar). El `VIGILANTES_TOKEN` solo da acceso de lectura a datos no personales. Esto significa que si el link de vigilancia se filtra, NO expone datos personales. Y si el link admin se filtra, no expone a TODOS los vigilantes.

---

## 11. Despliegue

### GitHub Pages

- Repo: https://github.com/Fabig76/santa-sofia-residentes
- URL pública: https://fabig76.github.io/santa-sofia-residentes/
- URL admin: https://fabig76.github.io/santa-sofia-residentes/admin.html
- Branch: `main`, path `/`, con `.nojekyll`

NO hacer `git push` sin OK explícito del operador.

### Apps Script (deploy manual desde cuenta `santasofia.clubresidencial@gmail.com`)

1. Abrir https://script.google.com/home
3. Proyecto: `Santa Sofía - Formulario Residentes Backend`
4. El archivo `Codigo.gs` actual es la versión **v1.9** (16-Sep-2026 12:02 — sección 3 v2.0)
5. **Cada "Nueva implementación" genera URL nueva** — pero para updates pequeños usar **"Nueva versión"** (preserva la URL). Verificar con `grep -n "APPS_SCRIPT_URL" js/*.js` que los 3 JS apuntan a la URL activa.

#### URL activa (deploy v1.9 "Versión 15" del 16-Sep-2026 12:02 — sufijo `/dev`)

```
https://script.google.com/macros/s/AKfycbzMdiAFqUdBuUDc093SdtgxgSggRFoIn30YqRArXpCSaf4rWIGBILQYLXLgpsLStLvyJQ/dev
```

Deploy ID: `AKfycbzMdiAFqUdBuUDc093SdtgxgSggRFoIn30YqRArXpCSaf4rWIGBILQYLXLgpsLStLvyJQ`
Archivo origen: `Codigo_gs_Santa_Sofia_v1.9-DEPLOYED-20260916-190941.gs` (55,742 bytes, subido a Drive)
- Drive: https://drive.google.com/drive/folders/1JGu7x5MmEG81q427y_K-2xmPGmuaRLAq

#### Nota sobre migración `/exec` → `/dev` (15-Sep-2026)

El endpoint `/exec` de Apps Script Web App está **deprecado por Google**: el gateway
responde de forma intermitente (a veces JSON, a veces HTML 404, a veces vacío). El
mismo deploy funciona con sufijo `/dev` (ruta directa al backend). **Al crear una
"Nueva implementación" Google SIEMPRE devuelve URL con `/exec`** en el diálogo;
tomar el ID y construir manualmente la URL con sufijo `/dev`. Receta completa en
`references/apps-script-exec-deprecation.md` y entrada "Migración de `/exec` a `/dev`"
en `docs/SESIONES.md`.
- Drive: https://drive.google.com/file/d/12doJNa_zlrEtkZOwImoo0Sowz1xmtTDq/view?usp=drivesdk

### Cambios v1.2 → v1.3

1. **Endpoints admin nuevos** (adminLookup, asignarDispositivos, devolverDispositivos)
2. **Hoja `Entregas`** se crea automáticamente con el primer uso
3. **Fix de defensa en profundidad** en lookup, lookupMatApto, lookupMatParq (devuelven JSON error rápido en <1s si los parámetros están vacíos, antes se colgaban 60s)
4. **Fix manejo de mascotas**: acepta strings "Sí"/"No" (antes solo booleanos true/false)

### Cambios v1.3 → v1.4

1. **Portal de vigilantes nuevo** (`vigilantesLookup`):
   - Endpoint de solo CONSULTA para el personal de vigilancia
   - Devuelve: residentes (nombres + parentesco), menores (nombres + edad), vehículos, parqueaderos, mascotas
   - **NO devuelve**: datos del propietario, teléfonos, correos, cédulas ni ningún dato personal
   - Token separado `VIGILANTES_TOKEN` para que comprometer el token de vigilancia no exponga el panel admin
2. **Helpers nuevos en backend**: `extractResidentesVisibles`, `extractMenoresVisibles`, `extractMascotasVisibles`, `extractParqueaderos`

### Cambios v1.4 → v1.5 (14-Sep-2026 22:53)

1. **Fix crítico `vigilantesLookup`**: reescrito para usar `rowToObject` (probado y funcionando) en lugar de `extractPlacas`, que estaba devolviendo vacío en el deploy.
   - **Causa raíz**: `extractPlacas` estaba roto o era una versión vieja en el deploy. El endpoint `lookup` (que usa `rowToObject`) sí devolvía los vehículos correctamente, pero `vigilantesLookup` (que usaba `extractPlacas`) no.
   - **Solución**: `vigilantesLookup` ahora llama `rowToObject(row.values)` y filtra/mappea los campos visibles. Esto elimina la dependencia del helper problemático.

### Cambios v1.5 → v1.6 (14-Sep-2026 12:58)

1. **Fix crítico `adminLookup`** (devolvía SIN la llave `placas`): el panel admin mostraba "Este apartamento no tiene vehículos ni motos registrados" AUN teniendo vehículos — imposible asignar tags/llaveros a una placa específica.
   - **Causa raíz**: `adminLookup` seguía usando el helper `extractPlacas(row.values)` (el mismo que ya estaba roto en `vigilantesLookup` y se corrigió en v1.5, pero se olvidó corregir en el endpoint admin).
   - **Solución**: `adminLookup` ahora deriva `placas` desde `obj.vehiculos` + `obj.motos` (salida de `rowToObject`, probado), mismo patrón que `vigilantesLookup`.
   - **Verificado en producción**: `adminLookup&apto=262` devuelve 2 placas (PFM367 + EJP61H) y el panel admin las renderiza con detalle. `apto=1122` devuelve `placas: []` sin error.

2. **Auditoría integral (read-only, sin tocar el Sheet en producción)**:
   - Sheet `Registros`: 24 registros (SS-0001 → SS-0024), 143 columnas intactas, sin duplicados.
   - 9 apartamentos con parqueadero vacío → confirma que "parqueadero opcional" era necesario y correcto.
   - Form público: los 7 contenedores dinámicos pueblan correctamente (residentes, menores, vehículos, motos, bicis, mascotas, emergencias), cero errores JS.
   - Endpoints verificados y funcionando: `nextId`, `lookupMatApto`, `lookupMatParq`, `lookup`, `vigilantesLookup`, `adminLookup`.
   - Tipo de parqueadero va embebido en `parq1Celda` ("Carro 119", "Moto 127"); NO hay columna "Tipo" separada.

### Cambios v1.6 → v1.8b (15-Sep-2026, Versión 14)

1. **Migración `/exec` → `/dev`** por deprecación del gateway de Google para Apps Script Web App. Misma URL del deploy, sufijo cambiado.
2. **Panel admin rediseñado** (`admin.html` + `js/admin.js`): UI más limpia, historial de entregas/devoluciones, asignación de tags individuales por placa, llaveros como texto.
3. **Sheet expandido a 191 cols** (versión previa 143): vehículos 3-4 (+12), motos 3-4 (+12), mascotas 3-4 (+20), parqueaderos 3-4 (+4).
4. **Hoja `Entregas`** se crea automáticamente con 10 columnas (Fecha, Tipo, N°Form, N°Apto, Llaveros, Tags, Placas Asignadas, Placas Devueltas, Observaciones, Admin).
5. **5 tipos de evento** soportados: `Llaveros Asignar`, `Llaveros Devolver`, `Tag Asignar`, `Tag Reasignar`, `Tag Devolver`.
6. **`vigilantesLookup` actualizado** para usar `rowToObject` (patrón v1.5) en vez de `extractPlacas`.

### Cambios v1.8b → v2.0/v2.1 (16-Sep-2026, Versión 15)

**Backend v1.9** (Versión 15, deployado por operador):
- Sección 3 reescrita: 2 filas × 6 inputs (v[191-202] nuevos)
- Sheet Registros expandido 191 → 203 cols
- `NUM_COLS = 203`
- `buildRowFromPayload` valida filas y lanza error si están incompletas
- `rowToObject` devuelve los 12 campos nuevos con fallback legacy

**Frontend v2.0** (commit `dd42746`):
- `index.html` sección 3 reescrita con 2 filas × 6 inputs
- `assets/styles.css` clase `.row.row-6` agregada con breakpoints responsive
- `js/app.js` `poblarFormulario` + `recolectar` + `validar` actualizados

**Frontend v2.1** (commit `9ee4a12`) — Fix estético:
- Asteriscos rojos quitados de los 10 labels (sección es totalmente opcional)
- Labels acortados para 1 línea
- Grid uniforme de 6 columnas (115px cada una)
- Inputs/selects a 38px de alto fijo
- Padding más generoso (18px)
- Texto de ayuda en itálica bajo cada fila

**Wireframes**:
- `docs/wireframe-parq-tercero-v19.html` — wireframe inicial v2.0 aprobado por operador
- `docs/wireframe-parq-tercero-v21.html` — wireframe comparativo ANTES/DESPUÉS del fix estético v2.1

---

## 11.1 Aptos de prueba para verificación

| Apto | N° Form | Datos que debe mostrar el portal vigilantes |
|---|---|---|
| **262** | SS-0002 | 2 residentes (Fandry esposa + Pablo esposo), 2 vehículos (Megane PFM367 + Moto EJP61H), 1 parqueadero (Carro 119), sin mascotas ni menores |
| **1122** | SS-0001 | Yazmin Rocha (titular) sin residentes adicionales, sin vehículos, sin parqueadero, sin mascotas (todo vacío) |
| **2000** | TEST-2000 | **Apto de prueba permanente** — datos sintéticos de YURY APTO DE PRUEBAS, 7 eventos en hoja Entregas (asignaciones/devoluciones de T-001, T-002, llaveros). Usado para regresión de admin panel y vigilancia. NO modificar ni borrar. |

Para verificar el portal vigilantes, consultar `apto=262` (el más completo) y `apto=1122` (el vacío). Para regresión admin, `apto=2000`.

---

## 12. Verificación post-deploy — receta

Después de cada deploy nuevo, probar en orden (reemplazar `<URL>` por la URL del Web App):

1. `<URL>?action=nextId` → `{"ok":true,"nextId":"SS-XXXX"}`
2. `<URL>?action=lookupMatApto&apto=311` → matrícula buena
3. `<URL>?action=lookupMatParq&celda=Carro%20109` → matrícula buena
4. `<URL>?action=lookup&numForm=SS-0001&apto=` → JSON error rápido (<1s) ← FIX v1.3
5. `<URL>?action=lookup&numForm=&apto=311` → JSON error rápido (<1s) ← FIX v1.3
6. `<URL>?action=adminLookup&token=X&apto=1122` → datos del apto ← ENDPOINT NUEVO
7. Pollear `https://fabig76.github.io/santa-sofia-residentes/js/app.js?_=$i` hasta que la URL nueva aparezca
8. Verificar visualmente con browser que las 12 secciones (sin 8) están completas y tienen inputs editables

---

## 13. Smoke tests end-to-end verificados

### 14-Sep-2026 (v1.3 deploy + fix script)

**Backend**:
- nextId → SS-0003 ✓
- lookupMatApto apto 311 → 280-214831 ✓
- lookupMatParq Carro 109 → 280-215010 ✓
- lookup con apto="" → 1.0s con JSON error ✓ (FIX cuelgue)
- adminLookup apto 1122 → Yazmin Rocha Calderón, CC 36178031 ✓

**Frontend público**:
- 12 secciones en orden correcto (sin 8)
- Sección 9 Mascotas: 10 hijos generados dinámicamente
- Sección 10 Emergencias: 4 hijos generados dinámicamente
- Autocompletar matrícula: apto 262 → 280-226067 ✓
- Inputs editables en todas las secciones ✓

**Frontend admin**:
- Buscar apto 1122 → muestra datos titular ✓
- Muestra "Placas registradas" (vacío para 1122 que no tenía vehículos)
- Botones "Registrar entrega" y "Marcar devolución" visibles ✓

**POST end-to-end con mascotas y emergencias**:
- POST con SS-0003 / apto 311 + Mascota 1 (Perro Rex Labrador No) + Mascota 2 (Gato Michi Persa Sí) + 2 emergencias
- HTTP 200 en 3.0s → `{"ok":true,"editMode":true,"numForm":"SS-0003"}`
- Sheet verificado: cols 111-130 y 131-136 escritas correctamente
- Fila de prueba borrada del Sheet

---

## 14. Bugs encontrados y resueltos

### Bug 14-Sep-2026: script inline rompe mascotas y emergencias

**Síntoma**: El residente podía ver las secciones 9 (Mascotas) y 10 (Emergencias) pero NO podía escribir en ellas — aparecían vacías.

**Causa raíz**: El operador quitó la sección 8 (Llaveros/Tags) con el commit 98f3d38, eliminando el `<div class="section">` del HTML pero NO eliminando el bloque de generación dinámica correspondiente del `<script>` inline. El script intentaba hacer `document.getElementById('dispositivos-container').innerHTML = html` pero `#dispositivos-container` ya no existía, por lo que `null.innerHTML` lanzaba `TypeError: Cannot set properties of null` que abortaba la ejecución ANTES de generar mascotas y emergencias.

**Fix**: Commit `a840214` eliminó las 16 líneas del bloque "Dispositivos (3)" del script inline en `index.html`.

**Lección aprendida**: Cualquier cambio de secciones debe mantener sincronizados el `<script>` inline y los `<div id="X-container">` del HTML. Verificar después con:
```js
document.querySelectorAll('#X-container').forEach(c => console.log(c.id, c.children.length))
```
Esperado: residentes=12, menores=8, vehiculos=4, motos=4, bicis=4, mascotas=10, emergencias=4.

### Bug v1.2: lookup con campos vacíos se cuelga 60s

**Síntoma**: Si llega una llamada `?action=lookup` con `apto` o `numForm` vacíos, el backend se queda 60s buscando sin éxito.

**Fix v1.3**: Validación temprana en `doGet` que devuelve JSON error en <1s.

### Bug v1.2: manejo de mascotas "Sí"/"No" se guarda vacío

**Síntoma**: Cuando el residente marca "Sí" o "No" en manejo especial, la celda del Sheet quedaba vacía.

**Causa**: El backend solo entendía booleanos `true`/`false`. Cuando el frontend enviaba string "Sí" o "No", no había match.

**Fix v1.3**: Acepta strings "Sí"/"Si"/"si" → "Sí" y "No"/"no" → "No".

### Bug v1.4: `extractPlacas` devolvía vacío en vigilantesLookup

**Síntoma**: El portal vigilantes mostraba "Vehículos y motos 0" aunque el Sheet tenía los datos.

**Causa raíz**: El endpoint `vigilantesLookup` usaba `extractPlacas` que estaba roto o era una versión vieja en el deploy. El endpoint `lookup` (que usa `rowToObject`) SÍ devolvía los vehículos correctamente — esto confirmó que el problema era específico de `extractPlacas`, no de los datos ni del Sheet.

**Diagnóstico clave**: Comparar dos endpoints contra el mismo apto:
- `lookup&numForm=SS-0002&apto=262` → devolvía `vehiculos: [Megane PFM367, Moto EJP61H]` ✓
- `vigilantesLookup&token=X&apto=262` → NO devolvía `vehiculos` ✗

**Fix v1.5**: Reescribir `vigilantesLookup` para usar `rowToObject(row.values)` y mappear/filtrar los campos visibles. No depender del helper problemático.

### Bug v1.4→v1.5: URL del Web App cambió al hacer "Nueva versión"

**Síntoma**: Después de re-deployar como "Nueva versión", el portal seguía consultando el backend viejo.

**Causa raíz**: Cada "Nueva implementación" genera una URL NUEVA. Pero cuando se hace "Nueva versión" (desde Administrar implementaciones), la URL PUEDE cambiar también. Los archivos JS (`app.js`, `admin.js`, `vigilantes.js`) seguían apuntando a la URL vieja (`AKfycbxAnuZ7...` de v5) cuando el backend ya estaba en `AKfycby8fjA...` (v6/v7/v8).

**Fix**: Actualizar `APPS_SCRIPT_URL` en los 3 JS con la URL correcta (commit `9939a7e`).

**Lección**: Después de CADA deploy (nueva implementación o nueva versión), verificar la URL del Web App y actualizar `APPS_SCRIPT_URL` en los 3 JS si cambió. Regla: `grep -n "APPS_SCRIPT_URL" js/*.js` debe mostrar la MISMA URL que el deploy activo.

### Bug 14-Sep-2026: "no está dejando editar el formato" — `#form-card` anidado en `#view-create`

**Síntoma reportado por operador**: "no está dejando editar el formato de los residentes". El residente iba a la pestaña "✏️ Editar mi registro", llenaba N° de formulario + N° de apto, hacía click en "Buscar mi registro", y NO veía el formulario. Solo aparecía el alert "Registro cargado" y el indicador "Modo edición activo" pero ninguna de las 12 secciones del form.

**Causa raíz**: `#form-card` está ANIDADO dentro de `#view-create` en `index.html` (línea 50 dentro del `<div id="view-create">` de la línea 49). Al abrir la pestaña "Editar mi registro", `setMode('edit')` ocultaba `#view-create`. Al buscar, `buscarRegistro()` ocultaba `#view-edit` y mostraba `#form-card` — pero su padre `#view-create` seguía con clase `hidden`, así que el form era invisible.

**Por qué no se detectó antes**: El alert `alert-create` y `editIndicator` están en otras posiciones del DOM (no dentro de view-create), así que seguían apareciendo y hacían creer que el form se había cargado. Solo el form-card completo (con las 12 secciones) estaba invisible.

**Fix (commit b6acc1f)**: En `buscarRegistro()` en `js/app.js`, agregar `$('#view-create').classList.remove('hidden')` entre ocultar view-edit y mostrar form-card.

```js
$('#view-edit').classList.add('hidden');
+ // FIX: #form-card está anidado dentro de #view-create...
+ $('#view-create').classList.remove('hidden');
$('#form-card').classList.remove('hidden');
```

**Verificación end-to-end** (con SS-0002 / apto 262 = YURY ESTEFFANIA GARCIA ROA, el más completo con 2 residentes + 2 vehículos):
1. Lookup → ok con datos completos (nombreProp=YURY ESTEFFANIA GARCIA ROA, ccProp=1.094.923.637, matriculaApto=280-226067, parq1Celda=Carro 119)
2. `formCard_h=false`, `viewCreate_h=false`, `viewEdit_h=true`, `editIndicator_h=false` → form visible
3. Submit → respuesta "¡Registro actualizado!" con numForm SS-0002 preservado (NO "creado")
4. Re-lookup confirma persistencia del cambio en Sheet
5. Mismo flujo probado en producción (https://fabig76.github.io/santa-sofia-residentes/) → funciona

**Lección arquitectónica**: Cualquier sección/form que se muestre tanto en modo create como edit NO debe estar anidada dentro de `#view-create` o `#view-edit`. O se saca a un contenedor neutral, o se manejan los toggles de los padres explícitamente. Esto aplica también a `success-card` (que también está dentro de view-create — por eso en modo edit funciona, pero es frágil).

---

## 15. Pendiente opcional (solo con OK del operador)

1. Borrar de Drive los archivos obsoletos:
   - `Codigo_gs_Santa_Sofia_v1.gs` y `_v1.1.gs` y `_v1.2.gs` (versiones viejas)
   - ZIPs obsoletos (v1, v1.1, v1.2, v1.3, v1.3.1, v1.3.2, v1.3.3)
   - Excel `matriculas_santa_sofia_COMPLETADO_PROPUESTA.xlsx` (v1 inicial)
2. Distribuir el QR (`14hIoPLQpAVx_3Du6vYwKjNYt3yIfdEUM`) por WhatsApp a residentes
3. Publicar aviso a la copropiedad de que el portal está activo
4. Si se quiere más seguridad: regenerar `ADMIN_TOKEN` y considerar OAuth Google real (no solo token compartido)

---

## 16. Estructura final del repo

```
santa-sofia-residentes/
├── .gitignore              # node_modules, .DS_Store, .env
├── .nojekyll               # GitHub Pages sirve archivos sin Jekyll
├── README.md               # descripción breve
├── index.html              # formulario público (12 secciones)
├── admin.html              # panel admin (gestión llaveros/tags)
├── vigilantes.html         # portal vigilantes (solo consulta)
├── assets/
│   ├── styles.css
│   └── logo.png
├── js/
│   ├── app.js              # lógica formulario público
│   ├── admin.js            # lógica panel admin
│   └── vigilantes.js       # lógica portal vigilantes
├── apps-script/
│   └── Codigo.gs           # backend (NO commiteado al repo, tiene ADMIN_TOKEN)
├── data/                   # Excels auxiliares (locales, no producción)
├── docs/
│   └── GUIA-PROYECTO-SANTA-SOFIA.md  # este archivo
├── qr/                     # archivos para generar QR
└── tests_local.py          # tests locales
```

---

## 17. Commits relevantes

### 14-Sep-2026 (sesión tarde — fix crítico edición + cambios de copy)

```
baa4f36 (HEAD -> main, origin/main) docs: renombrar radio 'Tenedor / Otro' a 'Encargado o administrador del inmueble'
b8a7ed7 docs: renombrar seccion 2 a 'Datos del encargado o administrador del inmueble'
b6acc1f fix: mostrar form-card al cargar registro en modo editar
4fac4fd docs: actualizar secciones 17 y 18 del GUIA con info final
6b6288c docs: manual de residentes para llenar el formulario
5d6ab21 assets: imagenes del manual de residentes
6a7c3b6 fix: corregir viewport y responsive del portal vigilantes para celular
410f170 docs: actualizar GUIA con v1.5, aptos de prueba y 2 bugs nuevos
9939a7e fix: actualizar APPS_SCRIPT_URL a version 8 (URL correcta)
3368521 chore: actualizar APPS_SCRIPT_URL a v1.4 deployada
c5c2444 docs: agregar seccion portal vigilantes (v1.4)
d416a77 feat: portal vigilantes (vigilantes.html + vigilantes.js)
a3f8524 docs: actualizar GUIA-PROYECTO con panel admin, v1.3 y fix script
a840214 fix: eliminar bloque dispositivos del script inline
3ce8c98 chore: actualizar APPS_SCRIPT_URL a v1.3 deployada
1a8bc1a feat: agregar panel admin para gestion de llaveros/tags
98f3d38 feat: quitar seccion llaveros/tags del form publico + actualizar finalidades
bddfd41 feat: reordenar campos parqueadero tipo-numero-matricula + readonly matricula
3baeebb feat: selector tipo parqueadero con mensaje explicito para evitar ambiguedad moto/carro
c08fe01 fix: deduplicar moto 60 (marcar como ambigua)
9f73ba5 fix: reconstruir lookup desde fila 2 + reasignar matriculas reales Bienes V1
36ad529 feat: actualizar archivo matriculas con datos del sheet nativo oficial
23662b9 feat: agregar 115 matriculas reales desde archivo bienes santa sofia V1
db31268 feat: formulario residentes santa sofia
```

### Cambios de copy (commits b8a7ed7 + baa4f36, 14-Sep-2026)

Solicitados por el operador para mejorar la terminología legal del formulario:

**Sección 2** (antes era "Datos del arrendatario / tenedor"):
- **Antes**: "Datos del arrendatario / tenedor (si aplica)" / "Llénala solo si tú eres arrendatario o tenedor."
- **Después**: "Datos del encargado o administrador del inmueble (si aplica)" / "Llénala solo si tú eres el encargado o administrador del inmueble y no el propietario."
- Archivos: `index.html`, `manual-residentes.html`, este `GUIA-PROYECTO-SANTA-SOFIA.md`

**Sección 0 radio "Diligencia como"** (tercera opción):
- **Antes**: "Tenedor / Otro"
- **Después**: "Encargado o administrador del inmueble"
- **IMPORTANTE — lo que se preservó para NO romper nada**:
  - El `value` interno del radio sigue siendo `"Tenedor / Otro"` (lo que se guarda en el Sheet)
  - La validación del backend (`apps-script/Codigo.gs` línea 211: `['Propietario','Arrendatario','Tenedor / Otro']`) NO se tocó → sigue aceptando el submit
  - Registros existentes en el Sheet con `diligencia="Tenedor / Otro"` siguen funcionando en modo edición (setRadio matchea por value, no por label)
- Archivos: `index.html` (etiqueta visible), `js/app.js` (mensaje de validación línea 477), `manual-residentes.html` (descripción)

**Si en el futuro se quiere que el Sheet también diga "Encargado o administrador del inmueble"** en la columna `diligencia` para registros nuevos (no solo la etiqueta visible), hay que:
1. Cambiar el `value` del radio a "Encargado o administrador del inmueble"
2. Actualizar la lista de validación del backend en `apps-script/Codigo.gs`
3. Migrar registros existentes del Sheet (script de migración que cambie "Tenedor / Otro" → "Encargado o administrador del inmueble")
4. Redeploy del backend de Apps Script

Esto requiere decisión y planificación, por eso no se hizo en esta sesión (el operador pidió "que nada se rompa nada").

---

## 18. Contactos y recursos

- **Operador**: Fabio Iglesias (fabig76@gmail.com)
- **Cuenta Apps Script**: santasofia.clubresidencial@gmail.com
- **Carpeta Drive del proyecto**: https://drive.google.com/drive/folders/1GHR3HITyjPlIFbGrEYZWVAuMewdSzxF7
- **Carpeta Drive operador (para deploys)**: https://drive.google.com/drive/folders/1JUN1ERZzkPH9KY98a7bd-2TGfK6f44U_

### Portales (GitHub Pages)

| Portal | URL | Descripción |
|---|---|---|
| Residentes (formulario público) | https://fabig76.github.io/santa-sofia-residentes/ | Llenar datos por apartamento |
| Admin (administración) | https://fabig76.github.io/santa-sofia-residentes/admin.html | Gestión de llaveros/tags |
| Vigilantes (portería) | https://fabig76.github.io/santa-sofia-residentes/vigilantes.html | Solo consulta |
| Manual residentes | https://fabig76.github.io/santa-sofia-residentes/manual-residentes.html | Guía paso a paso |

### Sheets

- **Sheet principal de respuestas**: https://docs.google.com/spreadsheets/d/1xL359rDrhb3_qbhY-tm2MfPXKBqbAehC3zWzsMv1PUo/edit
  Pestañas: `Registros` (191 cols desde v1.7 — parqueaderos/vehículos/motos/mascotas 2→4), `Maestros`
- **Sheet de matrículas lookup**: https://docs.google.com/spreadsheets/d/1qEnC5BCRags2r_RHQiB0LjK6Or1rx31Gvopr22-n12w/edit
  Pestañas: `Resumen y Matrículas`, `Apartamentos`, `Parqueaderos`

### Backend (Apps Script)

- **Web App URL activa**: https://script.google.com/macros/s/AKfycbzMdiAFqUdBuUDc093SdtgxgSggRFoIn30YqRArXpCSaf4rWIGBILQYLXLgpsLStLvyJQ/dev
- **Deploy ID**: `AKfycbzMdiAFqUdBuUDc093SdtgxgSggRFoIn30YqRArXpCSaf4rWIGBILQYLXLgpsLStLvyJQ`
- **Versión actual**: v1.8b (Versión 14, 15-Sep-2026 13:08)
- **Archivo origen**: `Codigo_gs_Santa_Sofia_v1.8b-FINAL-20260915-203100.gs` (md5 `5c0e6666ec331d5468fe6f14d62d7fe2`)
  - Drive: https://drive.google.com/file/d/1MAGWW1QMID4A9qAmx0esw0o-Icd0UBDT/view
- **Nota**: el sufijo es `/dev` (no `/exec`). El endpoint `/exec` está deprecado por Google. Ver sección 11 del GUIA y entrada "Migración de `/exec` a `/dev`" en SESIONES.md.

### Aptos de prueba

| Apto | N° Form | Uso |
|---|---|---|
| **262** | SS-0002 | Apto real más completo: 2 residentes, 2 vehículos, 1 parqueadero. Para pruebas de lookup y portal vigilantes. |
| **1122** | SS-0001 | Apto real vacío: titular sin residentes/vehículos/parqueadero. Para pruebas de estado negativo. |
| **2000** | **TEST-2000** | **Apto de pruebas permanente** (creado 15-Sep-2026). Titular "YURY APTO DE PRUEBAS", 3 vehículos (PFM367, GHI789, EJP61H), 2 residentes, 2 mascotas, 1 parqueadero. **Usar para TODAS las pruebas destructivas de admin/llaveros/tags** — NUNCA afecta residentes reales. NO borrar del Sheet. |

### Manual para residentes (Drive)

- **HTML**: https://drive.google.com/file/d/17o2UH-mBs-Bws43jx5fY5cpC17jMtDJ8/view?usp=drivesdk
- **URL pública**: https://fabig76.github.io/santa-sofia-residentes/manual-residentes.html

---

## §19. Módulo de Agendamiento de Mudanzas (deploy 05-Oct-2026)

**Versión backend**: Apps Script V17 (05-Oct-2026 18:19 COL)
**Versión frontend**: V2.2 (commit rama `feature/mudanzas`)
**URL del backend**: misma URL activa (V17 es "Nueva versión", preserva URL)

### 19.1 Concepto

Los residentes pueden reservar el ascensor de mudanzas desde la pestaña "Agendar mudanza" en el formulario principal. Es un módulo completo con:

- Verificación de propietario (mismas 3 firmas que Cerro Azul: SS-XXXX + apto + cc).
- Calendario de 2 meses con slots disponibles.
- Confirmación con ID de reserva.
- Vista de "Mis reservas" para ver y cancelar.

### 19.2 Arquitectura (5 endpoints, 1 Sheet pestaña)

**5 endpoints Apps Script** (4 GET/POST + 1 nuevo GET misReservas):

| Endpoint | Método | Descripción |
|---|---|---|
| `?action=verificarPropietario` | GET | Valida SS-XXXX + apto + cc del propietario |
| `?action=dispMudanzas` | GET | Devuelve slots disponibles por torre (con OPCIÓN B) |
| `?action=misReservas` | GET | Lista todas las reservas del numForm/apto |
| `action=reservarMudanza` | POST | Crea una reserva (con LockService) |
| `action=cancelarMudanza` | POST | Cancela una reserva (hasta 12 h antes del inicio) |

Nota V29: `?action=vigilanteVerMudanzas` (portería, ver `docs/spec-vigilantes-mudanzas.md`) expone también `observaciones` (col P) en cada reserva, igual que `misReservas` y `adminListarReservasMudanzas`. Sin ese campo la portería no puede mostrar los elementos autorizados.

**Sheet nueva pestaña "Mudanzas"** — 22 columnas (A..V, `MUDANZAS_NUM_COLS = 22`):
- ID Reserva, N° Formulario, N° Apartamento, Tipo Mudanza, Torre, Ascensor, Fecha Mudanza, Hora Inicio, Hora Fin, Nombre Propietario, CC Propietario, Celular, Correo, Empresa Mudanza, Placa Vehiculo, Observaciones, Fecha Reserva, Estado, Hash Dedupe, Realizada, Fecha Check, Vigilante.
- Las 19 primeras (A..S) son del módulo V17; Realizada, Fecha Check y Vigilante (T..V) las añadió el módulo de vigilancia (`docs/spec-vigilantes-mudanzas.md`).
- V29 no añade columnas: los elementos de los tipos "únicamente de elementos" se guardan en Observaciones (col P).

Se crea **idempotentemente** al primer uso (función `getMudanzasSheet()` en `Codigo.gs`).

### 19.3 Reglas de negocio

| Regla | Valor |
|---|---|
| Torres | 4 (Naranja, Amarilla, Verde, Azul) |
| Pares (comparten ascensor) | Naranja+Amarilla, Verde+Azul |
| Ascensor habilitado | Solo "A" en cada par (B bloqueado) |
| Slots L-V | 08:00-10:00, 10:00-12:00, 13:00-15:00, 15:00-17:00 (4 slots de 2h) |
| Slots Sábado | 08:00-10:00, 10:00-12:00 (2 slots, solo mañana) |
| Domingo y festivos | NO disponible (mensaje al usuario, sin rechazo automático) |
| Anticipación mínima | 1 día calendario (desde mañana; aviso real ~8 h–~32 h) |
| Cancelación permitida | hasta 12 horas antes del inicio del slot |
| Diligencia autorizada | "Propietario" o "Tenedor / Otro" (NO "Arrendatario", NO se agrega "Inmobiliaria") |
| Tipo de mudanza | 4 valores (col D): `Salida` (del arrendatario actual), `Ingreso` (del nuevo arrendatario), `Salida de elementos` e `Ingreso de elementos` (V29, "únicamente de elementos") |
| Descripción de elementos | Obligatoria en `Salida de elementos` / `Ingreso de elementos`: se escribe en Observaciones (col P). Bloqueo solo en el navegador (`js/app.js`); el backend no la valida. En `Salida` / `Ingreso` Observaciones sigue opcional |
| Email admin | santasofia.clubresidencial@gmail.com |
| Prefijo ID reserva | MD-0001, MD-0002, ... |

### 19.4 OPCIÓN B — Pares de torres (comparten ascensor)

Las 4 torres se agrupan en **2 pares** que comparten ascensor:
- Par 1: Naranja + Amarilla (mismo ascensor A físico).
- Par 2: Verde + Azul (mismo ascensor A físico).

**Regla de unicidad:** un slot ocupado en una torre **bloquea el mismo slot en la otra torre del mismo par**. Ejemplo: si Torre Naranja reserva sábado 10:00-12:00, entonces Amarilla NO puede reservar el mismo sábado 10:00-12:00 (mismo ascensor).

**Implementación:** el Sheet `Mudanzas` col E (Torre) sigue guardando la torre individual seleccionada por el residente (trazabilidad: "la reserva la hizo el de la torre Naranja"). El bloqueo se hace por **lógica** del backend, no por columna.

**Helpers OPCIÓN B:**
- `parDeTorre(torre)` → `'Naranja-Amarilla' | 'Verde-Azul' | null`
- `torresDelPar(parNombre)` → `['Naranja','Amarilla'] | ['Verde','Azul']`

**Hash de unicidad** se calcula sobre (par, ascensor, fecha, horaInicio) — no sobre (torre individual).

### 19.5 Frontend (4 vistas)

El formulario público tiene una nueva pestaña "🚚 Agendar mudanza" con 4 vistas:

1. **Vista 1 — Login**: pide SS-XXXX + apto + cc del propietario.
2. **Vista 2 — Formulario**: tipo de mudanza, torre, calendario, slot, datos adicionales.
3. **Vista 3 — Confirmación**: muestra ID Reserva + botones "Hacer otra" / "Ver mis reservas".
4. **Vista 4 — Mis reservas**: lista todas las reservas del numForm (Confirmadas + Canceladas), permite cancelar las Confirmadas.

### 19.6 Retry helper (mitigación HTML 500/405)

Descubierto en F7: cuando Apps Script hace MailApp.sendEmail() durante cold start, el POST puede devolver 500/405 aunque los datos SÍ se modifican en Sheet. El frontend incluye un wrapper `safePost(payload)` que:

- POST normal a /dev.
- Si la respuesta NO es JSON parseable (es HTML), esperar 2s, reintentar 1 vez.
- Si después del retry sigue HTML, retornar `{ok: true, pendingEmail: true, warning: 'Reserva enviada. Espere confirmación por email en 5 minutos.'}`.

Esto evita mostrar errores falsos al usuario.

### 19.7 Deploys Apps Script (cronología)

| Versión | Fecha | Cambio |
|---|---|---|
| V16 | 04-Oct-2026 17:46 | Módulo inicial (verificarPropietario, dispMudanzas, reservarMudanza, cancelarMudanza, getMudanzasSheet idempotente) |
| V17 | 04-Oct-2026 18:19 | + endpoint misReservas (lista reservas del numForm/apto) |
| V29 | 12-Nov-2026 15:27 | Tipos `Salida de elementos` / `Ingreso de elementos` (lista de tipos válidos 2→4), `etiquetaTipoMudanza()` en correos de confirmación, `vigilanteVerMudanzas` expone `observaciones`. Sin columnas nuevas. Spec: `docs/spec-mudanzas-tipos-elementos-v29b.md` |

### 19.8 Referencias

- `docs/spec-mudanzas.md` — spec completa del módulo (683 líneas, OPCIÓN B)
- `docs/spec-mudanzas-tipos-elementos-v29b.md` — spec de los 4 tipos de mudanza, incluidos
  "Salida de elementos" e "Ingreso de elementos" (V29, 616 líneas)
- `docs/auditoria-f5-mudanzas.md` — auditoría del frontend (F5) con 10 riesgos mitigados
- `apps-script/Codigo.gs` — constantes MUDANZAS_*, helpers, endpoints (líneas 1186-1831)

---

## §20. Admin v2.0 — Refactor con Tab Mudanzas (deploy 05-Oct-2026)

**Versión backend**: Apps Script V18 (05-Oct-2026 19:03 COL)
**Versión frontend**: V2.0 (commit `4965471` en main)
**URL del backend**: misma URL activa (V18 es "Nueva versión", preserva URL)

### 20.1 Concepto

Refactor del panel administrativo para añadir 2 tabs (👥 Residentes + 📦 Mudanzas), siguiendo el patrón de Cerro Azul. SIN Salón Social (no aplica a Santa Sofía).

El admin puede ver TODAS las reservas de mudanzas con filtros, pero NO cancela (esa acción la hace el residente desde la pestaña "Agendar mudanza" en el formulario principal).

### 20.2 Arquitectura (1 endpoint nuevo, frontend con tabs)

**1 endpoint Apps Script (V18)**:

| Endpoint | Método | Auth | Descripción |
|---|---|---|---|
| `?action=adminListarReservasMudanzas` | GET | ADMIN_TOKEN | Lista TODAS las reservas con filtros |

**Frontend refactorizado:**
- `admin.html` (288 líneas, +37 vs V1.0) — 2 tabs:
  - Tab "👥 Residentes" (default): secciones existentes envueltas (buscar/resumen/tags/llaves/historial).
  - Tab "📦 Mudanzas" (NUEVO): filtros + tabla renderizada.
- `js/admin.js` (496 líneas, +129 vs V1.0) — agregadas: navResidentes, navMudanzas, cargarMudanzasList, renderMudanzasTable, apiGet, fetchJson (local).

### 20.3 Endpoint `adminListarReservasMudanzen`

```
Input:    ?token=ADMIN_TOKEN&estado=Confirmada&torre=Naranja&proxDias=8
Filtros:
  - estado ∈ {Confirmada, Cancelada, Todas} (opcional, default Todas)
  - torre ∈ {Naranja, Amarilla, Verde, Azul} (opcional, default Todas)
  - proxDias ∈ [1-60] (opcional; calcula rango hoy → hoy+N)

Output:  {ok, total, filtros:{estado, torre, proxDias, fechaDesde, fechaHasta},
          reservas:[{id, numForm, apto, torre, ascensor, tipoMudanza, fecha,
                    horaInicio, horaFin, nombreSolicitante, ccSolicitante,
                    celular, correo, empresa, placa, observaciones, estado,
                    fechaReservaRaw}]}

Notas:
- Admin ve TODAS las reservas (no solo del numForm como misReservas).
- Filtro torre es INDIVIDUAL (Naranja vs Amarilla por separado).
- Sin paginación (volumen esperado: ≤ 100 reservas/mes).
- NO envía emails.
- Reusa getMudanzasSheet(), normalizarHora(), formatDateOnly() de V17.
```

### 20.4 Decisiones de diseño

| Decisión | Razón |
|---|---|
| Solo 2 tabs (Residentes + Mudanzas) | Santa Sofía no tiene Salón Social |
| Filtro torre INDIVIDUAL (no por par) | Admin puede querer ver específicamente Naranja vs Amarilla |
| NO acciones de admin en mudanzas | El residente cancela su propia reserva |
| Default estado=Confirmada | Más relevante para planning |
| Default proxDias=8 | Balance entre "todo" y "muy específico" |
| NO paginación | Volumen esperado pequeño |

### 20.5 Pruebas E2E verificadas

- Carga admin.html → 2 tabs visibles (default Residentes)
- Click tab Mudanzas → filtros cargados, tabla con 3 reservas (MD-0001/2/3)
- Filtro estado=Cancelada → 3 filas
- Filtro torre=Naranja → 2 filas (MD-0001 + MD-0003)
- Filtro proxDias=8 → 3 filas
- Click tab Residentes → secciones originales intactas (buscar/resumen/tags/llaves/historial)
- Buscar apto 1122 → muestra datos Yazmin Rocha (sin cambios funcionales)

### 20.6 Deploy Apps Script (cronología)

| Versión | Fecha | Cambio |
|---|---|---|
| V17 | 04-Oct-2026 18:19 | + endpoint misReservas |
| V18 | 04-Oct-2026 19:03 | + endpoint adminListarReservasMudanzen (admin v2.0) |

### 20.8 Referencias

- `docs/spec-admin-mudanzas.md` — spec completa del admin v2.0 (484 líneas)
- `apps-script/Codigo.gs` — función adminListarReservasMudanzen (líneas 1849-1928)
- `admin.html` — tabs navegación + filtros mudanzas
- `js/admin.js` — funciones navResidentes/navMudanzas/cargarMudanzasList/renderMudanzasTable

---

## §21. Vigilantes v2.0 — Sección Mudanzas + Check-in (deploy 05-Oct-2026)

**Versión backend**: Apps Script V20 (05-Oct-2026 20:01 COL)
**Versión frontend**: V2.0 (commit `59934d8` en main)
**URL del backend**: misma URL activa (V20 es "Nueva versión", preserva URL)

### 21.1 Concepto

Refactor del portal de vigilancia para incluir una sección de mudanzas idéntica al patrón Cerro Azul: lista de reservas + check-in (Sí/No realizada) por el vigilante. Patrón Cerro Azul vigilantes replicado.

El vigilante ahora puede:
1. Buscar residente por apartamento (sin cambios, sigue funcionando).
2. Ver lista de mudanzas programadas (por fecha o todas las recientes).
3. Marcar cada mudanza como Sí/No realizada, con su nombre como evidencia.

### 21.2 Arquitectura (2 endpoints + cambio estructural Sheet)

**2 endpoints Apps Script (V20)**:

| Endpoint | Método | Auth | Descripción |
|---|---|---|---|
| `?action=vigilanteVerMudanzas` | GET | VIGILANTES_TOKEN | Lista mudanzas por fecha (opcional) |
| `action=vigilanteCheckMudanza` | POST | VIGILANTES_TOKEN | Registra check-in del vigilante (Sí/No) |

**Cambio Sheet "Mudanzas" 19 → 22 columnas:**
- Col 20 (T): Realizada (Sí/No)
- Col 21 (U): Fecha Check (yyyy-MM-dd HH:mm:ss)
- Col 22 (V): Nombre del vigilante

La expansión se hace automáticamente vía `getMudanzasSheet()` al primer hit (idempotente, no toca datos existentes).

### 21.3 Decisiones de diseño

| Decisión | Razón |
|---|---|
| **Sección integrada** (NO tabs) | Operador eligió simple |
| **Banner actualizado** | "consultar residentes Y registrar check-in" |
| **Auto-expansión del Sheet** | Operador no quiere tocar el Sheet directamente |
| **LockService al write** | Previene race conditions entre vigilantes |
| **Filtro fecha opcional** | "Ver todas" muestra Confirmadas futuras + Canceladas recientes (últimos 30 días) |
| **Reusa `getMudanzasSheet`, `findReservaById`** | V18 ya los tenía |
| **Append a Codigo.gs** | No tocar código existente |
| **Retry `safePost()` y `apiGet()`** | Mitigar HTML 500/405 de Apps Script cold start MailApp |

### 21.4 Pruebas E2E verificadas

- Carga vigilantes.html → banner actualizado + sección mudanzas visible
- Click "Ver todas" → 3 cards (MD-0001/2/3) renderizadas
- MD-0001 ya tenía check previo (de F10 prueba) → muestra "Check: Sí por Juan Pérez"
- Llenar nombre "Vigilante Browser Test" → click "Sí" → POST → Sheet actualizado (T="Sí", U=fecha, V=nombre)
- Lista se recarga automáticamente después del check-in
- Buscador residente 1122 sigue funcionando (2 personas, 2 vehículos)
- index.html (form público) intacto

### 21.5 Deploy Apps Script (cronología)

| Versión | Fecha | Cambio |
|---|---|---|
| V18 | 04-Oct-2026 19:03 | adminListarReservasMudanzen |
| V19 | 04-Oct-2026 19:55 | vigilanteVerMudanzas + vigilanteCheckMudanza (sin auto-expansión) |
| V20 | 04-Oct-2026 20:01 | + auto-expansión del Sheet 19 → 22 cols |

### 21.6 Riesgos menores conocidos (no críticos)

- **HTML 500/405 al POST:** Apps Script cold start MailApp puede hacer que la respuesta JSON se pierda. Solución: `safePost()` con retry 1 vez (2s) en frontend. Si el retry falla también, retorna `pendingEmail:true` y muestra advertencia.
- **Auto-expansión sólo dispara en primer hit:** Si nadie llama a los endpoints de mudanzas, el Sheet no se expande. La V20 garantiza que cualquier llamada (ej. `dispMudanzas`) lo expande.
- **Vigilante puede escribir nombre libre:** Validación server-side: `trim().substring(0, 100)` para evitar nombres muy largos.

### 21.7 Referencias

- `docs/spec-vigilantes-mudanzas.md` — spec completa del vigilantes v2.0 (350 líneas)
- `apps-script/Codigo.gs` — funciones vigilanteVerMudanzas + vigilanteCheckMudanza (líneas 1957-2066)
- `vigilantes.html` — sección "📦 Mudanzas programadas" agregada
- `js/vigilantes.js` — funciones cargarMudanzas/renderMudanzas/checkIn/apiGet/safePost

---

## §22. Seguridad — Auditoría y Fixes (05-Oct-2026)

### 22.1 Resultado de la auditoría F11

Se auditaron los 3 portales + backend Apps Script V20. Reporte completo en `docs/auditoria-f11-completa.md`.

**2 bugs reales encontrados y corregidos:**

| Bug | Severidad | Fix aplicado |
|---|---|---|
| B1: XSS en renderizado de datos del Sheet (app.js + admin.js no escapaban) | 🔴 ALTO | `escapeHtml()` en app.js (8 lugares) + `esc()` en admin.js renderMudanzasTable (9 campos) |
| B2: Sin validación de longitud en empresa/observaciones/telefono | 🟠 MEDIO | `substring`/validación de máx en backend (empresa 100, placa 20, obs 500) |

**1 falso positivo descartado:** OPCIÓN B no estaba rota (mi prueba falló porque MD-0001 estaba Cancelada).

### 22.2 Estado de seguridad por componente

| Componente | escapeHtml | XSS status |
|---|---|---|
| `js/app.js` (público) | 8 usos (post-fix) | ✓ SEGURO |
| `js/admin.js` | 27 usos (post-fix) | ✓ SEGURO |
| `js/vigilantes.js` | 28 usos | ✓ SEGURO |

### 22.3 Protecciones que ya funcionaban correctamente

- Token inválido → "Token invalido" (server-side, en todos los endpoints)
- Torre inválida → validación whitelist (Naranja/Amarilla/Verde/Azul)
- Fecha demasiado próxima (hoy o anterior) → "Las mudanzas deben agendarse con al menos 1 días calendario..."
- CC incorrecta → validación con normalizarCC (solo dígitos)
- LockService.getScriptLock (timeout 30s) previene race conditions en reservar/cancelar/check-in
- Hash dedupe usa PAR (no torre) — OPCIÓN B correcta
- Vigilante nombre truncado a 100 chars

### 22.4 Nota sobre tokens compartidos

`ADMIN_TOKEN` y `VIGILANTES_TOKEN` están reconstruidos en los JS públicos (patrón Cerro Azul). Cualquiera que lea el código fuente puede verlos. Es decisión de diseño del operador. Alternativa (no aplicada): OAuth real de Google.

### 22.5 Deploy V21 — COMPLETADO

El Fix #3 (validación de longitudes) está en `Codigo.gs` (md5 `9367c9d7711b39817e30592ede806299`) y fue **desplegado como V21** (04-Oct-2026 21:29) por el operador. Los fixes de frontend (escapeHtml) ya están en GitHub Pages.

**Verificación V21 (8 tests, todos pasaron):**
- observaciones > 500 chars → rechazado
- empresa > 100 chars → rechazado
- placa > 20 chars → rechazado
- reserva normal → aceptada (MD-0006)
- OPCIÓN B verificada: slot de par Verde-Azul bloqueado correctamente

**Estado final de seguridad: TODOS los fixes desplegados y verificados en producción.**

---

## §23. Endpoint adminBorrarReserva (05-Oct-2026)

### 23.1 Concepto

Endpoint de limpieza para el admin: borra la fila física de una reserva de mudanzas por su ID. Se creó porque las reservas de prueba de los E2E quedaban visibles en admin/vigilantes (no existe borrado para el residente — solo "cancelar", que no borra la fila).

### 23.2 Endpoint

| Endpoint | Método | Auth | Descripción |
|---|---|---|---|
| `action=adminBorrarReserva` | POST | ADMIN_TOKEN | Borra la fila de la reserva `idReserva` (MD-XXXX) del Sheet Mudanzas |

Body JSON: `{ "action": "adminBorrarReserva", "token": ADMIN_TOKEN, "idReserva": "MD-XXXX" }`

### 23.3 Cronología de deploy

| Versión | Fecha | Cambio |
|---|---|---|
| V22 | 05-Oct-2026 | + adminBorrarReserva (limpieza de 6 reservas de prueba MD-0001..MD-0006) |

### 23.4 Nota técnica (POST a Apps Script)

Para llamar el endpoint desde el agente usar Python `urllib`/`requests`, NO `curl -L` (que convierte POST→GET al seguir el 302 y devuelve HTML en alemán). Ver skill `santa-sofia-residentes`.

---

## §24. Portal de Arrendatarios (05-Oct-2026)

Replica el patrón Cerro Azul (`residente.html`), adaptado a Santa Sofía. Spec completo: `docs/spec-arrendatarios.md`.

**Backend V23** (md5 `ee97ab8ecf0a9d1f6c721a704c8679de`):
- 1 helper: `verificarAccesoResidenteOPropietario(apto, cc)` — busca CC en v[6] propietario o slots v[30,35,40,45] residentes.
- 5 endpoints (R.1-R.5): `getEstadoResidente`, `verificarResidente`, `registrarResidente`, `actualizarResidente`, `clearResidente`.
- LockService en los 3 writes + Logger.log en clearResidente.
- Bugfixes Cerro Azul: BUGFIX-012 (editMode en submitRecord preserva numForm), BUGFIX-013 (normalizar r.parentesco → r.parent), BUGFIX-018 (NO exponer numForm/nombres/propietario sin CC).

**Frontend**: `arrendatario.html` (6 vistas), `js/arrendatario.js`, `assets/arrendatario.css`, `js/clear-residente.js`. Pestaña "Portal Arrendatario" en `index.html`. Header interno "Portal del Residente".

**Lógica**: el portal funciona para Propietario/Tenedor/Arrendatario, pero el residente entra con CC (slots 1-4) y el propietario usa el flujo "EDITAR MI REGISTRO" de `index.html`.

**clearResidente** (F3b) limpia secciones 5/5.1/6/7/9/10 — **INCLUIDO vehículos 3-4 (v[143..154]) y mascotas 3-4 (v[167..186])** (diferencia vs Cerro Azul). SOLO el propietario (CC contra v[6]) puede ejecutar.

---

## §25. BUGFIX-017 — numForm NUNCA en respuestas a no autenticados (05-Oct-2026, V24)

**Vulnerabilidad CRÍTICA**: `submitRecord` modo creación (Codigo.gs línea 710, antes del fix) filtraba el numForm del registro EXISTENTE a cualquier no autenticado que intentara crear para un apto ocupado.

**Vector de ataque (3 pasos, sin credenciales):**
1. No autenticado abre `index.html` → "Enviar/Crear registro" → escribe apto (ej. 1122).
2. El error revela "Tu N° de formulario es SS-XXXX".
3. Con SS-XXXX + 1122 → "Editar mi registro" → lookup devuelve los 203 campos del propietario → leer/sobrescribir todo.

**Violaba Ley 1581/2012** (datos personales a terceros no autenticados).

**Fix V24** (md5 `3125758d73b43c3ff365813739cf551c`):
1. Línea 710: mensaje de error de duplicado ya NO incluye numForm — "Usa la opción 'EDITAR MI REGISTRO' con tu N° de formulario para modificarlo, o contacta a la administración (santasofia.clubresidencial@gmail.com)."
2. `registrarResidente` (R.3): ya NO devuelve `numForm` del propietario al residente que se autoregistra (fuga menor).

**Verificado**: POST a submit con apto ocupado + matriculaApto manual → error nuevo sin numForm. ✓

**Legítimos (NO son fuga)**:
- Mensajes de éxito al propietario que ACABA de crear/editar SU registro (mostrar SU numForm).
- editIndicator "Tu N° de formulario se conserva".
- Inputs de numForm (es INPUT del usuario, no respuesta).

**Lección replicable**: numForm es CREDENCIAL DE EDICIÓN (numForm + apto = acceso total al registro en flujo "EDITAR MI REGISTRO"). Auditar TODOS los endpoints públicos por fugas de credenciales. Equivalente a BUGFIX-017 (Cerro Azul) y BUGFIX-018 (getEstadoResidente).

---

## §26. Ajustes UX post-V24 (05-Oct-2026)

Cambios cosméticos en el frontend. **No afectan backend ni lógica de negocio.**

### 26.1 Opciones de "Diligencia como" en el portal principal

**Antes** (3 opciones): Propietario | Arrendatario | Tenedor / Otro (Encargado o administrador del inmueble).

**Ahora** (2 opciones): Propietario | Tenedor / Otro (Encargado del inmueble).

**Razón**: los arrendatarios NO llenan este formato inicial. Usan el Portal Arrendatario (`arrendatario.html`) para autoregistrar sus datos DESPUÉS de que el propietario ya creó el registro.

**Backend**: sigue aceptando 'Arrendatario' como valor válido de `diligencia` (defensa en profundidad, por si llega de otro flujo). El frontend del portal principal ya no lo ofrece.

### 26.2 Renombrar "Encargado o administrador del inmueble" → "Encargado del inmueble"

Label del radio de diligencia, título de la sección 2 en `index.html`, comentario HTML y manual de residentes.

**Value interno del radio**: sigue siendo `'Tenedor / Otro'` (mismo patrón Cerro Azul: el operador renombra la etiqueta visible pero mantiene el value para no romper registros existentes en el Sheet).

**Backend**: NO requiere modificación. Usa campos `nombreArr`/`ccArr`/`correoArr`/`celArr` (v[17..20]) y el value `'Tenedor / Otro'`, ninguno referencia el título de la sección.

### 26.3 Layout de "Diligencia como" en `index.html`

**Antes**: compartía fila (50%) con "Fecha de diligenciamiento" — los 3 radios se apretujaban.
**Ahora**: "Diligencia" va en su propia fila completa (`grid-column: 1 / -1`) con `flex-wrap: wrap` y `gap: 14px`. Los radios se reacomoda si no caben.

### 26.4 Botón "Volver" movido al final en `arrendatario.html`

Estaba en un `<nav>` dentro del `<header>` (desbalanceaba el encuadre superior). Movido a un `<div>` entre `</main>` y el `<footer>`. El header queda limpio con solo logo + título.

### 26.5 Logo corregido en `arrendatario.html`

Path del logo era `assets/logo.jpg` (incorrecto). El logo real es `assets/logo.png`. Corregido en 2 lugares: `<link rel="icon">` y `<img>` del header.

### 26.6 "Portal Arrendatario" integrado en `mode-tabs`

**Antes**: estaba en un `<div class="mode-external">` separado (suelto, debajo de los 3 tabs).
**Ahora**: es un 4to elemento `<a>` dentro del mismo `<div class="mode-tabs">` con clase `mode-tab` (mismo estilo que los otros 3 tabs).

Commits: `623dc17` (logo), `2fbe414` (tabs), `38d579e` (layout diligencia), `6fdef46` (quitar Arrendatario), `4dd0bb7` (renombrar label), `9c3ef6d` (botón Volver), `ee0a3f6` (sección 2).

---

## §27. V25 — Traducción "Tenedor / Otro" → "Encargado" en Sheet (05-Oct-2026)

### Problema

El radio de "Diligencia como" tiene `value="Tenedor / Otro"` (value interno) pero label visible "Encargado del inmueble". El Sheet muestra el value, por eso aparecía "Tenedor / Otro" en la columna `diligencia` (v[4]).

### Solución (opción C — solo registros nuevos)

El backend traduce al guardar. El frontend queda igual (sigue con `value="Tenedor / Otro"`).

### Cambios en backend (V25, md5 `337f5194946c0b10acbed375233c9d1a`)

**`buildRowFromPayload` línea 748** — al construir la fila, si `diligencia === 'Tenedor / Otro'`, guardar `'Encargado'` en v[4]:
```javascript
v[4] = String(d.diligencia || '').trim();
if (v[4] === 'Tenedor / Otro') v[4] = 'Encargado';
```

**`verificarPropietarioMudanza` línea 1567** — validación para agendar mudanzas acepta ambos valores (retro-compat con registros viejos):
```javascript
if (diligencia !== 'Propietario' && diligencia !== 'Tenedor / Otro' && diligencia !== 'Encargado') { ... }
```

### Resultado

| Tipo de registro | Sheet muestra |
|---|---|
| NUEVO (post-V25) | "Encargado" |
| VIEJO (pre-V25) | "Tenedor / Otro" (sin migración) |

- Frontend: sin cambios (sigue con `value="Tenedor / Otro"`).
- Validación mudanzas: acepta ambos valores.
- Sin migración retroactiva del Sheet.

### Verificación

POST de prueba con `apto=9999` + `diligencia="Tenedor / Otro"` creó registro SS-0088 (fila 90). Verificado con `lookup(SS-0088, 9999)`: `diligencia: "Encargado"`. ✓

### Nota

- El registro SS-0088 (fila 90) es de prueba y quedó en el Sheet. Si quieres eliminarlo, hazlo manualmente (no hay endpoint de delete para Registros, solo para Mudanzas).
- **NOTA 14-Oct-2026:** El endpoint `adminBorrarRegistro` SÍ existe ahora (deploy V26). Ver §19 abajo.

---

## 19. Email de confirmación post-envío (V26, 14-Oct-2026) — DESPLEGADO

### Problema detectado

Cuando un residente terminaba de llenar el formulario de registro, el código SS-XXXX se generaba y se mostraba en la success-card de pantalla, pero el residente NO recibía ningún email con ese código. Si el residente no anotaba el código en pantalla (muchos no lo hacían), lo perdía para siempre — la administración NO puede recuperarlo (el texto en pantalla lo dice textualmente).

### Solución (deploy V26)

**Backend (Codigo.gs V26, md5 `65dc77187c2baf5377d0276fe55a5743`):**

- `enviarEmailConfirmacionResidente(data, numForm, editMode)` — nueva función al inicio de la sección Emails (línea 1817). Envía email al titular del registro con CC a `santasofia.clubresidencial@gmail.com`. Asunto: "Registro creado/actualizado — Santa Sofía Club Residencial V.I.S — N° SS-XXXX". Cuerpo con saludo, datos del registro, aviso de guardar el código, instrucciones para editar.

- `submitRecord()` modificado — agrega bloque try/catch antes del return (línea 729-739). Si falla el email, el registro SIGUE creado y response retorna `emailSent: false, emailWarning: '...'`.

- `adminBorrarRegistro(idRegistro)` — nuevo endpoint (línea 2237) paralelo a `adminBorrarReservaMudanza`. Borra filas del Sheet "Registros" por numForm. Requiere `ADMIN_TOKEN`. Para limpieza de registros de prueba.

**Frontend (`js/app.js` V2, md5 `2c3022e88313047a93385d716dd95f04`):**

- `enviarFormulario()` migrado de `fetch` directo a `safePost()` — usa el helper que ya existía con retry contra cold start de MailApp.

- `mostrarExito()` muestra warning amarillo si `data.pendingEmail` o `data.emailSent === false` — informa al residente que revise spam si no recibe el email en 5 minutos.

### Flujo end-to-end (cuando residente crea un nuevo apartamento)

1. Residente llena el form en `https://fabig76.github.io/santa-sofia-residentes/` (apartamento, datos del titular, autorización Ley 1581, firma)
2. Click "📤 Enviar formulario"
3. Frontend hace POST a Apps Script `/submit`
4. Backend `submitRecord()` valida, escribe fila al Sheet con `numForm` correlativo (ej. SS-0106)
5. Backend `enviarEmailConfirmacionResidente()` envía email al `correoProp` + CC admin
6. Frontend recibe response `{ok:true, numForm:"SS-0106", emailSent:true}`
7. Frontend muestra success-card con SS-0106 + botones "Imprimir comprobante" / "Enviar otro registro"

### Pruebas F7 verificadas (14-Oct-2026)

| Test | Resultado |
|---|---|
| POST submit TEST-2000 editMode=true | ✅ ok:true, numForm:TEST-2000, emailSent:true |
| POST submit apto=9996 (creación) | ✅ ok:true, numForm:SS-0104, emailSent:true |
| POST submit apto=9994 | ✅ ok:true, numForm:SS-0105, emailSent:true |
| POST submit apto=9993 (correo real) | ✅ ok:true, numForm:SS-0106, emailSent:true |
| POST submit correoInválido | ✅ Rechazado "Correo del titular inválido" (regex) |
| adminBorrarRegistro('NOEXISTE') | ✅ "No se encontró registro" (token OK) |

### Patrón a aplicar en otros módulos

Cualquier endpoint de Apps Script que ESCRIBA al Sheet y necesite notificar al usuario:
1. Crear función `enviarEmailXxxUsuario(data, ...)` clonando de `enviarEmailConfirmacionResidente` (línea 1817) o `enviarEmailConfirmacionResidenteMud` (línea 1837)
2. Llamarla con `try/catch` dentro de la función de Sheet
4. Retornar `{emailSent:bool, emailWarning:string|null}` en el response
5. Frontend usa `safePost()` (no `fetch` directo)
6. `mostrarExito()`-equivalente muestra pendingEmail/emailSent al usuario

### Referencia

- `docs/spec-email-post-envio.md` — spec completo (332 líneas, decisiones D1-D8, 10 secciones)
- `docs/SESIONES.md` (entrada 14-Oct-2026) — bitácora del F14
- `README.md` — sección "Deploy Email post-envío"
- Skill: `references/email-post-envio-v26.md` + `references/email-post-envio-f14.md` + `references/admin-token-mismatch-pitfall.md`

## §28. V32 — Llaveros, tags y edición desde admin (02-Dic-2026, Apps Script versión 30)

> Reemplaza lo descrito en §10 sobre llaveros "K-NNN", devoluciones de llaveros y
> `tag_reasignar`. Detalle completo y verificación en `docs/SESIONES.md` (entrada 02-Dic-2026).

### Regla: columnas de tags = `TAG_SLOTS` (única fuente)
Ninguna función debe calcular columnas de vehículos con fórmulas (`61 + i*6`, etc.): ese error
escribía tags en columnas de bicicletas y dispositivos hasta V31. Índices 0-based:

| Slot | Placa | Tag | Letra columna Tag |
|---|---|---|---|
| V1 | 64 | 66 | BO |
| V2 | 70 | 72 | BU |
| V3 | 146 | 148 | ES |
| V4 | 152 | 154 | EY |
| M1 | 76 | 78 | CA |
| M2 | 82 | 84 | CG |
| M3 | 158 | 160 | FE |
| M4 | 164 | 166 | FK |

Los vehículos se identifican por **placa**; se escribe solo la celda del tag (`setValue`).

### Endpoints
- `actualizarEntrega` (admin): `llaveros_asignar` (reemplaza la lista del apto), `tag_asignar`
  (`tags:[{placa, tag}]`, solo los que cambian), `tag_devolver` (`placa`).
  `llaveros_devolver` y `tag_reasignar` responden error. `asignarDispositivos` y
  `devolverDispositivos` desactivados.
- `vigilanteEntregarLlaveros` (POST, token vigilantes): `apto`, `llaveros`, `vigilante`, `recibe`.
- `vigilantesLookup` devuelve `llaveros`; `adminLookup` devuelve `slot` por placa y el historial
  con `devueltos` y `por`.
- `submitRecord` con `adminEdit:true` + `adminToken` (solo edición): sin correo, fila
  "Registro Editado".

### Hoja Entregas (sin columnas nuevas)
Tipos nuevos de fila: "Registro Editado" (admin) y "Tag Devolver" registrado por `sistema`
(vehículo retirado por el residente). La columna J ("Admin") ahora puede decir `admin`,
`sistema` o `Vigilante: <nombre>`. Las filas viejas con "K-001" se leen como 1.

### Pruebas
`tests/test-backend-v32.js` (36 pruebas) sobre `tests/gas-sim.js`, con `tests/seed-sintetico.json`.
No subir al repo exportaciones reales de la base (datos personales).

