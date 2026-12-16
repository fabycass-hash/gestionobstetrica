
*Nombre proyecto:* FR-ObstetriCare
*Plataforma:* App de escritorio macOS (Apple Silicon M1-M4), instalador .dmg, offline-first y Windows
*Stack:* Tauri + React + TypeScript + Tailwind + SQLite cifrada local y también puedes elegir los propios 
*Usuario principal:* Matrona / Ginecóloga / Obstetra en consulta privada Chile

#### 1. ROLES Y PERMISOS
Rol | Permisos
**Admin / Dueña** | Todo: config, usuarios, precios, SII, ver auditoría, respaldos
**Matrona / Profesional** | Agenda propia, crear/editar ficha, recetas, exámenes, escalas, calculadora
**Recepcionista** | Agenda, crear paciente, cobrar/boleta, no edita ficha clínica
**Solo lectura** | Ver ficha sin editar, para supervisión
Login con contraseña + Touch ID Mac. Sesión expira en 30 min sin uso.

#### 2. MÓDULOS Y PANTALLAS

*2.1 Dashboard*
Widgets: Citas hoy, Controles atrasados, Embarazadas por trimestre, Ingresos hoy/mes, Alertas riesgo.
Click en cita -> abre ficha paciente.

*2.2 Agenda*
Vista día/semana/mes. Crear cita: paciente, profesional, box, tipo (Control Prenatal, Gineco, Eco, Puerperio, Urgencia), duración 15/30/45/60 min, estado (Confirmada, En sala, Atendida, No show, Cancelada).
Acciones: Arrastrar para mover, re-agendar en 1 click, recordatorio WhatsApp.
Filtros: Por profesional, por tipo, por estado.

*2.3 Pacientes*
Buscador por RUT, nombre, teléfono.
Campos: Nombres, Apellidos, RUT (validar dígito verificador chileno), Fecha nacimiento, Edad auto, Teléfono, Email, Dirección, Previsión (Fonasa A/B/C/D, Isapre + plan, Particular), Contacto emergencia, Alergias (texto rojo siempre visible), Grupo sanguíneo, Antecedentes.
Lista: Activas embarazadas, Puerperio, Ginecológicas, Todas.

*2.4 Ficha Clínica - Personalizable*
Estructura base inmutable:
- *Anamnesis:* G/P/A/C, FUR, FUM, Menarquia, MAC, Antecedentes personales, Quirúrgicos, Alergias, Hábitos, Violencia, Salud mental.
- *Examen Físico:* Peso, Talla, IMC auto, PA (sistólica/diastólica), FC, Altura uterina, FCF, Presentación, Edema, Proteinuria.
- *SOAP:* S, O, A, P con editor rico + plantillas.
- *Archivos:* PDF, JPG, PNG, subir eco, exámenes, consentimientos. Máx 20MB para cada archivo.
- *Timeline:* Orden cronológico de controles, exámenes, recetas, boletas.

*Editor de plantillas:* Admin crea plantilla con campos: Texto corto, Texto largo, Número, Fecha, Select, Checkbox, Escala. Ejemplo plantilla "Control 28 semanas": Peso, PA, AU, FCF, Edema, Proteinuria, Glucosa, Plan.
*Auditoría:* Cada guardado crea versión. No se puede borrar, solo anular con motivo y firma.

*2.5 Control Prenatal*
- Gestograma visual con semana actual.
- Gráficos: Peso, PA, Altura uterina, FCF vs tiempo.
- Checklist de controles por semana: 11-14 screening, 20-24 morfológica, 24-28 TTOG, 32-34 crecimiento, 36-38 control final.
- Alertas automáticas: PA >=140/90, AU fuera de percentil, FCF <110 o >160.

*2.6 Control Ginecológico*
Ficha separada: Motivo, PAP (fecha, resultado Bethesda), VPH, Mamografía, Eco transvaginal, Anticoncepción, Climaterio, ITS.
Recordatorio: PAP vence en X días.

*2.7 Calculadora Obstétrica - Panel lateral siempre disponible*
Ver fórmulas abajo en sección 4.

*2.8 Escalas*
Ver sección 5. Cada escala guarda puntaje, fecha, profesional, y genera texto automático en SOAP.

*2.9 Órdenes y Recetas*
- Orden de exámenes: Plantillas predefinidas, selección múltiple, PDF con logo, RUT, CIE-10, firma.
- Receta: Buscador medicamento, dosis, vía, frecuencia, duración, indicaciones. Alerta si medicamento es categoría X en embarazo.
- Estado examen: Pendiente / Realizado / Revisado.

*2.10 Facturación SII*
Flujo: Terminar control -> Seleccionar prestación (ej: Control Prenatal $45.000) -> Generar boleta -> Enviar a SII vía proveedor (LibreDTE / Bsale API) -> PDF + envío WhatsApp/Email.
Campos: Tipo boleta (Exenta 99% salud), Folio, Fecha, RUT receptor, Monto, Medio pago (Efectivo, Transferencia, Tarjeta).
Debe guardar CAF y respuesta SII. Libro de boletas mensual exportable a Excel.

*2.11 Configuración*
Profesionales, Prestaciones y precios, Plantillas ficha, Datos clínica (logo, RUT, dirección, teléfono), Conexión SII (certificado digital .pfx, ambiente Certificación/Producción), Respaldo automático.

#### 3. MODELO DE DATOS (SQLite)

Tablas: `users`, `patients`, `appointments`, `clinical_notes` (versiones), `prenatal_controls`, `gyne_controls`, `exams`, `prescriptions`, `scales_results`, `invoices`, `templates`, `audit_log`.

Reglas:
- `patient.rut` único, validado.
- `clinical_notes` nunca UPDATE, solo INSERT nueva versión con `previous_version_id`.
- `audit_log`: user_id, action, table, record_id, timestamp, ip.

#### 4. FÓRMULAS EXACTAS - CALCULADORA

*4.1 Edad Gestacional por FUR*
`FPP = FUR + 280 días`
`EG_dias = Hoy - FUR`
`EG = EG_dias / 7` -> Semanas = floor, Días = resto
Regla Naegele: FUR + 7 días - 3 meses + 1 año.

*Caso prueba 1:* FUR 2026-01-05. Hoy 2026-04-10. EG_dias = 95. EG = 13 sem + 4 días. FPP = 2026-10-12.
*Caso prueba 2:* FUR 2025-12-20. FPP = 2026-09-26.

*4.2 Por FIV*
- Transferencia Día 3: `FPP = Fecha_Transferencia + 263 días`. EG al transferir = 17 días (2 sem + 3 días).
- Transferencia Día 5 blastocisto: `FPP = Fecha_Transferencia + 261 días`. EG al transferir = 19 días (2 sem + 5 días).
- Fórmula general: `EG_dias = (Hoy - Fecha_Transferencia) + (14 + Día_Embrión)`

*Caso prueba:* Transferencia Día 5 el 2026-02-10. FPP = 2026-10-29. Hoy 2026-04-10, EG = 78 días = 11 sem + 1 día.

*4.3 Por Ecografía*
Si EG por eco difiere >7 días en 1er trimestre, >10 días en 2do, >14 días en 3ro, usar EG por eco y recalcular FPP = Fecha_Eco + (280 - EG_Eco_dias).

*4.4 Beta-hCG*
`Duplicación_horas = 48 _ log(2) / log(HCG2/HCG1)`
`% Aumento 48h = (HCG2 - HCG1) / HCG1 _ 100`
Interpretación: En embarazo viable temprano, aumento esperado >=53% en 48h. Si <53% -> mostrar alerta amarilla: "Aumento menor a esperado, considerar control / eco". No diagnosticar.

*Caso prueba:* HCG1 500 el Lunes 08:00, HCG2 1100 Miércoles 08:00. Aumento = 120%, Duplicación = 42.1h -> Normal.

*4.5 Líquido Amniótico*
`ILA = Q1 + Q2 + Q3 + Q4` (en cm)
Normal 5-25 cm. Oligohidramnios <5. Polihidramnios >25.
Pozo mayor: Normal 2-8 cm. <2 oligohidramnios, >8 polihidramnios.

*4.6 Discordancia Gemelar*
`Discordancia % = (Peso_Mayor - Peso_Menor) / Peso_Mayor * 100`
Alerta si >=20% amarilla, >=25% roja.
*Caso:* Feto A 2400g, Feto B 1800g. Discordancia = (2400-1800)/2400 = 25% -> Alerta roja.

*4.7 IMC*
`IMC = Peso_kg / (Talla_m ^2)`

#### 5. ESCALAS - DEFINICIÓN

*Apgar:* 5 ítems 0-2: Frecuencia cardíaca (0 ausente, 1 <100, 2 >100), Esfuerzo respiratorio (0 ausente, 1 débil, 2 fuerte), Tono muscular (0 flácido, 1 flexión, 2 activo), Irritabilidad refleja (0 nula, 1 mueca, 2 llanto), Color (0 azul/pálido, 1 cuerpo rosado extremidades azules, 2 rosado). Total 0-10. Guardar a 1 y 5 min.

*Bishop:* 5 ítems: Dilatación (0 cerrado, 1: 1-2cm, 2: 3-4cm, 3: >=5cm), Borramiento (0: 0-30%, 1: 40-50%, 2: 60-70%, 3: >=80%), Estación (-3:0, -2:1, -1/0:2, +1/+2:3), Consistencia (0 firme, 1 media, 2 blanda), Posición (0 posterior, 1 media, 2 anterior). Total 0-13. >=8 favorable inducción.

*Silverman-Andersen:* 5 signos 0-2: Aleteo nasal, Quejido espiratorio, Retracción intercostal, Retracción xifoidea, Disociación toraco-abdominal. Total 0-10. 0 normal, 1-3 leve, 4-6 moderado, >=7 grave.

*Edimburgo EPDS:* 10 preguntas, cada una 0-3. Total 0-30. >=10 alerta, >=13 derivar a salud mental. Guardar respuestas individuales.

*LATCH:* 5 ítems 0-2: Latch (agarre), Audible (deglución), Tipo pezón, Confort (dolor), Hold (posición). Total 0-10. <7 necesita apoyo lactancia.

#### 6. REQUISITOS NO FUNCIONALES

- Offline 100%, inicio en <2 seg.
- Cifrado SQLite AES-256, backup diario automático cifrado a carpeta elegida.
- Exportar ficha a PDF.
- Atajos: Cmd+N paciente, Cmd+A agenda, Cmd+K buscador, Cmd+C calculadora.
- Diseño: Sidebar izquierda, contenido central, panel calculadora derecha colapsable. Tipografía 15px mínimo, alto contraste.
