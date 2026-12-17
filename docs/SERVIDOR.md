# Ayelen · Traslado a un servidor

La dirección de GitHub Pages distribuye la interfaz local. Solo la versión servida por el contenedor comparte información entre navegadores. Las aplicaciones nativas y la página estática continuarán trabajando con sus propias bases. No redirijas Pages ni elimines el sitio mientras haya copias pendientes de exportar.

## Antes de contratar

Conserva la carpeta privada de migración fuera del repositorio y en una segunda ubicación cifrada bajo tu control. El espacio de desarrollo es temporal. La carpeta contiene la base del portal con la cuenta titular, la clave privada para emitir licencias, una carpeta de respaldos y el archivo de comprobación. Los instaladores y las publicaciones de GitHub excluyen estos datos. El código fuente por sí solo no recupera la cuenta o la clave privada. Guarda por separado la contraseña del titular.

El portal usa un proceso Node.js 24 con SQLite en un volumen local. Los eventos clínicos se cifran con AES-256-GCM y una clave por cuenta protegida con scrypt. Los identificadores, usuarios y datos de facturación del acceso requieren confidencialidad en disco. Usa cifrado de volumen, respaldos externos cifrados y acceso administrativo restringido. No montes la base en una carpeta de sincronización ni inicies réplicas simultáneas.

## Copia y despliegue

1. Elige como fuente la copia más actual de cada ficha. Desde Configuración → Transferencia cifrada genera un archivo .frc protegido. No mezcles registros paralelos ni borres el original. La importación requiere una cuenta vacía y admite hasta 75 MB de JSON descifrado en el servidor. Una copia con las pacientes de demostración no se admite.
2. Para regenerar la carpeta privada, pausa las escrituras del portal de origen. Desde la raíz del proyecto ejecuta el siguiente comando con Node 24 y un destino nuevo fuera del repositorio. Si ya tienes la copia verificada y el portal no ha cambiado, pasa al siguiente punto.

```sh
node web/migrate.mjs /ruta/privada/origen /ruta/privada/ayelen-migracion
```

El origen contiene data/web.db y license.pem. La utilidad realiza una copia coherente con la API de SQLite, verifica integridad, relaciones, recuentos y clave pública. Conserva por separado el historial de respaldos diarios.

3. Prepara un servidor Linux con disco persistente cifrado, Docker Engine y Compose v2. Configura DNS hacia la máquina, abre 80 y 443 para Caddy y restringe SSH. Transfiere la carpeta verificada mediante SSH al directorio nuevo /srv/fr-private. Antes de iniciar, comprueba el contenido y asigna a la cuenta del contenedor los permisos mínimos.

```sh
cd /srv/fr-private
sha256sum -c SHA256SUMS
sudo chown -R 1000:1000 data backups license.pem
sudo chmod 700 data backups
sudo chmod 600 license.pem data/web.db
```

4. En una copia limpia del proyecto toma .env.example como base de .env, asigna el dominio real sin protocolo a FR_DOMAIN y configura FR_PRIVATE=/srv/fr-private. Deja Stripe vacío para mantener los cobros deshabilitados. Protege .env con permisos 600. Ejecuta desde la raíz del proyecto.

```sh
docker compose config -q
docker compose up -d --build
docker compose ps
curl -fsS https://TU-DOMINIO/api/health
```

5. Comprueba el certificado, el estado saludable y el ingreso del titular con su contraseña original. Verifica el plan Ilimitado. En la cuenta vacía, antes de crear registros, importa el .frc en Configuración. Compara pacientes, versiones SOAP, adjuntos, folios y citas con el origen. Las contraseñas de otros profesionales no se transfieren. Prueba en dos navegadores con la misma cuenta y confirma los cambios tras unos segundos antes de retirar el origen. Usa el dominio del servidor en todos los dispositivos que deban compartir fichas.

## Operación y recuperación

Los cambios se registran con control de versión. Guarda y verifica los datos antes de cambiar de dispositivo. Si otro navegador modificó la ficha, conserva tu borrador y vuelve a cargarla. La sesión de servidor caduca tras 30 minutos de inactividad. El servicio necesita conexión con el servidor.

El portal intenta guardar una instantánea diaria en backups. Configura también copias cifradas externas, monitoreo del espacio y de errores de respaldo y una prueba periódica de restauración en otra máquina. Para restaurar, detén los servicios, aparta el directorio data completo con sus archivos WAL y SHM, crea un directorio data vacío con los permisos indicados y coloca la instantánea elegida como web.db. Valida la integridad y el acceso antes de reanudar escrituras. Para revertir, detén el servicio y recupera el directorio completo apartado. La clave de licencias se respalda por separado. La copia diaria puede no incluir los últimos cambios.

## Licencias y pagos

Prueba individual de 72 horas y licencia anual de USD 49 con pago único. El vencimiento conserva consulta y exportación. La autorización local funciona sin conexión, depende del dispositivo y no garantiza una única prueba por persona. Para activar cobros, configura primero las credenciales de prueba de Stripe en STRIPE_SECRET_KEY y STRIPE_WEBHOOK_SECRET. Registra https://TU-DOMINIO/api/stripe para checkout.session.completed y checkout.session.async_payment_succeeded. Verifica importe, firma y reintentos en pruebas antes de cambiar a producción. Tras pagar, vuelve a ingresar para consultar el plan y obtener la licencia firmada para el mismo nombre de usuario. Nunca distribuyas license.pem. El cobro de acceso a Ayelen es independiente de las boletas clínicas y del SII.

Antes de utilizar fichas reales se requiere validación clínica, de privacidad, de permisos, de recuperación y de seguridad. Esta versión es para evaluación.
