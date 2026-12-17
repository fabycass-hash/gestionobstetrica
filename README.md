# Ayelen

**FR Studio de Fabian R. Castro** · Versión 0.3.0 de evaluación

Aplicación de escritorio para consulta obstétrica y ginecológica en Chile. Este MVP está destinado a evaluación con datos ficticios. Requiere revisión clínica, de privacidad y de seguridad antes de su uso asistencial.

![Inicio con pacientes ficticias](docs/inicio.png)

## Acceso y dispositivos

**Mac con Apple Silicon** · Usa la revisión 2 en [ZIP](https://github.com/fabycass-hash/gestionobstetrica/releases/download/v0.3.0-beta.1/Ayelen-Mac-arm64-r2.zip) o [DMG](https://github.com/fabycass-hash/gestionobstetrica/releases/download/v0.3.0-beta.1/Ayelen-Mac-arm64-r2.dmg). Descarta el DMG original de esta beta, que falló la comprobación de firma. La revisión 2 tiene firma ad hoc verificada y sigue pendiente de notarización. Sus sumas están en SHA256-Mac-r2.txt.

Descomprime el ZIP o monta la imagen, arrastra Ayelen a Aplicaciones y ábrela desde allí. Si macOS informa que la app está dañada, detente y revisa que hayas descargado la revisión 2.

- [iPhone, iPad y navegadores](https://fabycass-hash.github.io/gestionobstetrica/). En Safari usa Compartir → Agregar a inicio y abre el icono **antes** de activar el perfil. Instalar y abrir desde Safari puede crear dos almacenes distintos. Selecciona Activar la primera vez y luego Iniciar sesión. La primera carga requiere conexión. Una vez descargada la interfaz, la aplicación guarda los datos cifrados en IndexedDB. Evita navegación privada y borrar datos del sitio.
- [Instaladores de prueba](https://github.com/fabycass-hash/gestionobstetrica/releases). En Mac y Windows selecciona Personal, escribe el usuario y la clave, pulsa Continuar y repite la clave al activar por primera vez. Las cuentas liberadas se reconocen al activar sin código. Comprueba el plan en la barra lateral. Para un perfil anual con licencia elige la opción de US$49. Los perfiles de prueba disponen de 72 horas. Equipo requiere el nombre del titular y las credenciales propias. Clínica anterior abre la base de versiones anteriores.
- Cada perfil local establece su propia contraseña al activarse. La exención local por identificador solo afecta a la licencia. Acceder a una base ya creada requiere su contraseña. No se incluyen credenciales de servidor en las descargas.
- En Configuración → Transferencia cifrada exporta un archivo .frc con una clave de al menos 12 caracteres y guárdala por separado. Importa en un perfil nuevo antes de editarlo. Verifica las fichas y adjuntos antes de cambiar de dispositivo. No hay combinación de bases. Mantén una copia maestra y otra externa. Borrar el almacenamiento del navegador puede eliminar los registros locales.
- [Preparación del servidor y migración](docs/SERVIDOR.md). El acceso compartido requiere desplegar el portal HTTPS y abrir ese mismo dominio en los dispositivos. El pago en línea queda pendiente de configurar.

## Ejecutar el proyecto

Se requiere Node.js 24 con npm, Rust estable con Cargo y las herramientas nativas de [Tauri 2](https://v2.tauri.app/start/prerequisites/). La primera instalación y la compilación descargan dependencias. La aplicación instalada trabaja localmente.

- En macOS Apple Silicon instala Xcode Command Line Tools con `xcode-select --install` y Rust mediante rustup. Usa una terminal arm64. Comprueba que tienes Perl y make para OpenSSL.
- En Windows x64 instala Visual Studio Build Tools con Desarrollo para el escritorio con C++, Windows SDK, WebView2, Rust MSVC, Strawberry Perl y NASM. Comprueba que perl y nasm estén en PATH. Usa PowerShell en la raíz del proyecto.
- En Linux para desarrollo se necesitan WebKitGTK 4.1, GTK 3, librsvg, pkg-config, un compilador C, make, Perl y las bibliotecas de desarrollo de OpenSSL. La sesión Cloud preparada dispone de estas herramientas en `/workspace/.dev`. Allí ejecuta primero `source /workspace/.dev/env` y arranca Xvfb en :91 si no hay pantalla virtual activa.

```sh
npm ci
npm run tauri dev
```

El ejecutable abre la interfaz. La pestaña de Vite por sí sola no dispone de comandos Rust. Selecciona **Demo** y crea una contraseña para el usuario inicial `admin` de al menos 12 caracteres. No hay una clave predeterminada. El primer ingreso genera tres fichas ficticias, una gestación de 28 semanas, una gemelar de 32 y una paciente ginecológica. Las fechas se calculan el día de creación. La opción **Personal** utiliza otra base, sin pacientes de ejemplo. Revisa los precios iniciales antes de registrar cobros.

Configuración permite modificar el nombre del profesional inicial y crear usuarios con permisos de administración, profesional, recepción y lectura. Las cuentas pertenecen a la instalación del usuario del sistema operativo. No hay sincronización entre equipos. En Mac se solicita Touch ID además de la contraseña cuando LocalAuthentication ofrece biometría. La sesión se bloquea tras 30 minutos de inactividad. Guarda antes de dejar el equipo.

Atajos con Cmd en Mac o Ctrl en Windows. N crea una paciente, A abre la agenda, K busca pacientes y C alterna la calculadora. Para mover una cita, arrástrala sobre otro día o edita fecha y hora.

![Ficha gemelar de demostración](docs/ficha.png)

## Pruebas

```sh
npm test
npm run test:web
npm run build
npm run build:mobile
npx playwright install chromium webkit
node web/mobile.mjs
node web/local-mobile.mjs
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --debug --no-bundle
```

El frontend usa React, TypeScript, Tailwind y Vite. El proceso Rust valida los permisos y ejecuta SQLx con SQLCipher compilado y OpenSSL. Las tablas almacenan el registro en JSON con columnas SQL generadas, relaciones e índices únicos. Las notas forman cadenas de versiones. Los disparadores impiden UPDATE y DELETE en notas y auditoría. Anular agrega una versión con motivo y confirma la contraseña del autor. Esta confirmación local no equivale a firma electrónica avanzada.

## Crear instaladores

En un Mac Apple Silicon, desde la raíz después de `npm ci`.

```sh
rustup target add aarch64-apple-darwin
npm run tauri build -- --target aarch64-apple-darwin --bundles dmg
```

Busca el archivo en `src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/`. Abre el DMG y arrastra la aplicación a Aplicaciones.

En Windows x64, desde la raíz después de `npm ci`.

```powershell
rustup target add x86_64-pc-windows-msvc
npm run tauri build -- --target x86_64-pc-windows-msvc --bundles nsis
```

El instalador queda en `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`. La configuración incluye el instalador sin conexión de WebView2. Ejecuta el archivo EXE para iniciar la instalación.

También se incluye [Instaladores de escritorio](.github/workflows/instaladores.yml). Cuando el flujo esté en la rama predeterminada de GitHub, se puede lanzar manualmente desde Actions o mediante una etiqueta v*. Descarga los artefactos de cada plataforma desde la ejecución. No se han configurado certificados de distribución, firma ni notarización. Gatekeeper y SmartScreen pueden bloquear versiones de prueba. Distribuye únicamente versiones verificadas y firmadas.

## Datos y respaldo

La base SQLCipher se cifra con una clave aleatoria. Cada archivo `login-*.key` protege esa clave mediante Argon2id y ChaCha20-Poly1305. La columna password_hash guarda el sobre cifrado, nunca la contraseña. Protege el perfil completo con permisos del sistema y cifrado de disco. Los permisos internos no aíslan usuarios que comparten credenciales del sistema y tienen acceso directo a los archivos.

- macOS usa `~/Library/Application Support/cl.fr.obstetricare/`.
- Windows usa `%APPDATA%\\cl.fr.obstetricare\\`.
- Las subcarpetas `perfil-…`, `clinica` y `demo` separan las bases. Conserva juntos `data.db` y los archivos de acceso. Sin contraseña y archivos de acceso no hay recuperación remota.
- El primer acceso del día genera una copia cifrada y se revisa cada diez minutos mientras la sesión está abierta. Por defecto se guarda en `respaldos` dentro de cada base. En Configuración → Clínica indica la ruta absoluta de una carpeta privada en otra unidad. Verifica periódicamente la restauración. La copia diaria refleja el momento en que se creó.
- Para restaurar, cierra la aplicación, conserva el directorio actual aparte y copia el contenido de la carpeta diaria a la carpeta original vacía. Abre con la contraseña que correspondía a esa copia.
- Los PDF, archivos exportados y CSV se guardan sin cifrado en Descargas tras confirmación. Los recordatorios se copian manualmente. Revisa el destinatario y las autorizaciones de privacidad.

## Alcance de la evaluación

El [documento funcional original](docs/FUNCIONAL.md) describe el alcance objetivo. Las boletas del MVP son borradores locales sin validez tributaria. La interfaz EmisorDTE, el ambiente y la referencia del certificado quedan disponibles para una integración posterior. No cargues claves privadas. No se envían datos al SII, WhatsApp ni correo. La receta y la orden incluyen espacio para firma manuscrita. El libro mensual se exporta en CSV compatible con Excel.

Las escalas registran puntajes por ítem. Para EPDS utiliza un cuestionario validado y transcribe los valores ya codificados. Las alertas de medicamentos cubren solo ejemplos y no sustituyen una base farmacológica. La alerta de altura uterina requiere ingresar límites de referencia. Los umbrales solicitados son orientativos. Para beta-hCG de 500 a 1100, la fórmula da 42,197… horas, que redondean a 42,2 h. El ejemplo del documento indica 42,1 h. No uses una alerta aislada para diagnosticar.

La validación en Linux no sustituye las pruebas de instalación, seguridad, restauración, Touch ID, rendimiento con grandes volúmenes y revisión clínica en los sistemas de destino. El objetivo de arranque inferior a dos segundos queda por medir en esos equipos.
