# Mis clases · Particulares

Aplicación web sencilla para llevar el control de clases particulares: alumnos, horas, importes, pagos y copias de seguridad. Funciona sin backend y sin conexión; la sincronización en la nube es opcional.

- HTML, CSS y JavaScript puro. Sin frameworks, sin build.
- Interfaz con efecto cristal (glassmorphism): barra, resumen y diálogos translúcidos con desenfoque; el resto de tarjetas usa superficies ligeras para no penalizar el rendimiento en móvil.
- Barra de navegación inferior (sustituye a la cabecera superior) con Inicio, Alumnos, Datos y Cuenta, y botón central para añadir clases. Los paneles comparten el ancho y la redondez de la barra, se abren con una pequeña separación sobre ella y bloquean el scroll de la página.
- Datos guardados primero en el `localStorage` del navegador.
- Sincronización opcional entre dispositivos con Firebase (Authentication + Firestore).
- Diseño mobile-first, en español, con modo claro y oscuro automático.
- Instalable como PWA y disponible offline.
- Fechas en formato DD/MM/AAAA y moneda en euros (€).

## Cómo abrirla en local

La app básica funciona abriendo `index.html`, pero para probar la PWA, el funcionamiento offline y la nube necesita servirse por HTTP. Desde la carpeta del proyecto:

```bash
# Opción 1: Python
python -m http.server 8000

# Opción 2: Node.js
npx serve .
```

Abre `http://localhost:8000` en el navegador. El service worker solo se activa en `localhost` o en HTTPS.

## Publicarla gratis en Vercel

La app es estática y no necesita build. El archivo `vercel.json` ya lo configura como framework «Other», deja el comando de build vacío y añade cabeceras para que el service worker y la configuración de Firebase no queden cacheados.

La versión publicada de este proyecto está en:

`https://apparticulares.vercel.app`

### Con la CLI (sin necesidad de Git)

Desde la carpeta del proyecto:

```bash
npx vercel login
npx vercel
npx vercel --prod
```

En el primer despliegue:

- Nombre del proyecto: por ejemplo `apparticulares`.
- Directorio del código: `./`.
- Framework Preset: **Other** (ya viene forzado por `vercel.json`).
- Build Command: vacío.
- Output Directory: vacío o `.`.

`vercel` crea una URL de previsualización; `vercel --prod` publica la versión definitiva.

### Desde GitHub

1. Sube el proyecto a un repositorio.
2. En Vercel, entra en **Add New → Project** e importa el repositorio.
3. En **Framework Preset**, elige **Other**.
4. Deja **Build Command** vacío y **Output Directory** vacío o `.`.
5. Pulsa **Deploy**.

Cada push a la rama principal volverá a desplegar la app automáticamente.

### Después de desplegar

- Añade el dominio de producción en **Firebase → Authentication → Settings → Authorized domains**, en este proyecto `apparticulares.vercel.app` (sin `https://` ni ruta).
- Los despliegues de previsualización de Vercel usan otros dominios. Firebase no admite comodines, así que el acceso con cuenta solo funcionará en los dominios que añadas expresamente. Para el día a día usa el dominio de producción.
- Si usas un dominio propio, añádelo también a los dominios autorizados de Firebase.
- HTTPS y el service worker funcionan directamente; la app se puede instalar en el móvil igual que en local.
- Para actualizar, ejecuta `npx vercel --prod` o haz push a Git. Si cambias archivos de la app, sube antes `CACHE_NAME` en `sw.js`.

## Publicarla también en GitHub Pages

1. Crea un repositorio en GitHub, por ejemplo `mis-clases`.
2. Sube todos los archivos del proyecto manteniendo las carpetas `icons/`, `tests/` y `vendor/`.
3. En el repositorio ve a **Settings → Pages**.
4. En **Build and deployment**, elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`. Guarda.
5. En unos segundos estará disponible en:

   `https://TU-USUARIO.github.io/mis-clases/`

No hay que compilar nada. Las rutas son relativas, así que funciona igual dentro de una subcarpeta de GitHub Pages. En este caso, añade `TU-USUARIO.github.io` a los dominios autorizados de Firebase.

## Instalarla en el móvil

- **Android (Chrome/Edge):** abre la web publicada y usa el menú del navegador → **Instalar aplicación** o **Añadir a pantalla de inicio**. También puede aparecer un botón **Instalar aplicación** dentro de **Datos**.
- **iPhone (Safari):** abre la web en Safari → botón **Compartir** → **Añadir a pantalla de inicio**.
- Tras la primera visita, la app queda cacheada y funciona sin conexión.

Los datos de cada instalación/navegador son independientes. Sin nube, para pasarlos a otro dispositivo usa **Datos → Exportar copia** e **Importar una copia**. Con la nube configurada, inicia sesión con la misma cuenta en ambos dispositivos.

## Uso rápido

1. **Alumnos**: añade a cada niño/niña y su precio por hora.
2. **Añadir clase**: elige alumno, fecha y horas (acepta decimales como `0,5` o `1,5`). Un solo toque guarda la clase.
3. **Resumen**: cambia de mes con las flechas o con los chips **Meses con clases** y consulta el total a recibir, las horas, lo pendiente y lo cobrado.
4. **Filtro por alumno**: toca un chip o el nombre de un alumno para ver todas sus clases del mes y editar/borrar registros.
5. **Pagos**: toca la etiqueta **Pendiente/Pagado** de un alumno para marcar su mes. El total pendiente se actualiza al instante. Si después añades una clase, cambias su importe o la borras, ese mes vuelve a **Pendiente** automáticamente para no dejar importes sin cobrar. Cambiar solo la fecha dentro del mismo mes conserva el estado de pago.
6. **Datos**: exporta un JSON de seguridad regularmente. Importar una copia sustituye todos los datos actuales (se pide confirmación).

Cada clase guarda el precio/hora que tenía el alumno en el momento de registrarla. Si después cambias su tarifa, las clases antiguas mantienen su importe.

## Sincronización opcional con Firebase

La app funciona completa sin configurar nada: en ese caso guarda solo en el dispositivo y muestra **Nube no configurada** en la pantalla de cuenta. Si rellenas la configuración de Firebase, podrás entrar con correo y contraseña y tener los mismos datos en varios dispositivos.

### 1. Crear el proyecto

1. Entra en <https://console.firebase.google.com> y crea un proyecto (por ejemplo `mis-clases`). Puedes desactivar Google Analytics.
2. En la página del proyecto, pulsa el icono **Web** (`</>`) para añadir una app web. Ponle un nombre y no marques Firebase Hosting.
3. Firebase mostrará un objeto `firebaseConfig`. Copia solo sus valores en `firebase-config.js`, dentro de `window.FIREBASE_CONFIG`. No pegues las líneas `import` ni `initializeApp` del ejemplo: esta app usa la SDK compat incluida en `vendor/firebase/`.
4. En **Authentication → Sign-in method**, activa **Correo electrónico/contraseña**.
5. En **Firestore Database**, crea la base de datos. Elige una ubicación cercana (por ejemplo `europe-west1` o `europe-west3`) y empieza en modo de producción.
6. Publica las reglas de seguridad del apartado siguiente.

### 2. Reglas de Firestore

Cada usuario solo puede leer y escribir su propio documento `users/{uid}`. Las reglas ya están en `firestore.rules`:

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

Puedes pegarlas en **Firestore Database → Reglas → Publicar**, o desplegarlas con la CLI:

```bash
npm install -g firebase-tools
firebase login
firebase use TU-ID-DE-PROYECTO
firebase deploy --only firestore:rules
```

El archivo `firebase.json` ya apunta a `firestore.rules`.

### 3. Dominios autorizados

En **Authentication → Settings → Authorized domains**, comprueba que están:

- `localhost` (para pruebas en tu ordenador).
- `apparticulares.vercel.app` (dominio de producción en Vercel).
- `TU-USUARIO.github.io` (solo si publicas también en GitHub Pages).

Todos sin `https://` ni ruta.

Sin este paso, el acceso con correo funcionará en local pero no en la web publicada.

### 4. Uso de la cuenta

- Pulsa el icono de nube en la barra inferior o **Datos → Cuenta y sincronización**.
- Crea una cuenta o entra con una existente.
- La primera vez, si tanto la nube como este dispositivo ya tienen datos, la app te preguntará si quieres conservar los locales o usar los de la nube. No se sobrescribe nada sin confirmar.
- Los cambios se suben solos unos instantes después de cada modificación. La nube también se escucha en tiempo real: si cambias algo en otro dispositivo, se actualiza aquí.
- **Sincronizar ahora** fuerza una comprobación manual.
- **Cerrar sesión** deja los datos en el dispositivo; si hay cambios sin subir, avisa antes.
- Si los datos de la nube y del dispositivo han cambiado a la vez, aparece un diálogo para elegir **Usar los de la nube** o **Subir los de este dispositivo**. La app no mezcla ni sobrescribe datos sin preguntar.

### Cómo funciona por dentro

- Se guarda un único documento por usuario: `users/{uid}` con `schema`, `children`, `classes`, `payments`, `clientUpdatedAt`, `updatedAt` y `deviceId`.
- `localStorage` sigue siendo la fuente de verdad local: la app funciona y guarda aunque no haya conexión.
- Firestore activa su caché persistente; los cambios hechos offline se envían al recuperar la conexión.
- El SDK de Firebase 13.4.0 está incluido en `vendor/firebase/` para que la PWA no dependa de la CDN y siga funcionando offline.
- Las reglas impiden que una cuenta pueda leer o escribir los datos de otra. La `apiKey` web de Firebase es pública por diseño; la seguridad real está en las reglas y en la autenticación.

### Privacidad, límites y copias

- Con la nube activada, alumnos, clases y pagos se guardan en Google Cloud (Firebase). Sin configurarla, no sale nada del dispositivo.
- El plan gratuito **Spark** de Firebase es más que suficiente para un uso personal. Consulta los límites actuales en <https://firebase.google.com/pricing>.
- La nube no sustituye a una copia de seguridad: si pierdes el acceso a la cuenta, sigue haciendo **Datos → Exportar copia** de vez en cuando.
- La app no recibe ni almacena contraseñas; las gestiona Firebase Authentication.

## Datos y localStorage

La información se guarda primero en el navegador del dispositivo:

- Si borras los datos de navegación, pierdes la copia local (aunque con la nube configurada podrás recuperarla al entrar de nuevo).
- En modo privado o con otro navegador/dispositivo no estarán tus datos locales; usa la nube o una copia JSON.
- El archivo exportado contiene alumnos, clases, precios históricos y pagos.

## Pruebas

Hay una batería de pruebas de los cálculos con datos de ejemplo (totales mensuales, importes por alumno, precios históricos, pagos, redondeo, cambio de mes y validación de copias). Requiere Node.js 18 o superior:

```bash
node --test tests/calculations.test.js
```

También se comprobó en un navegador headless: alta de alumnos y clases, edición, borrado, filtro por alumno, pagos, exportación e importación de copias, persistencia tras recargar, carga offline mediante service worker, y la sincronización con Firebase mediante los emuladores (alta de cuenta, subida inicial, descarga en un segundo dispositivo, conflictos en ambos sentidos, cola offline y cambios durante una subida).

Para probar la nube sin un proyecto real hace falta Firebase CLI y los emuladores:

```bash
firebase emulators:start --only auth,firestore --project demo-mis-clases
```

Después, en `firebase-config.js`, usa un proyecto `demo-...` y define `window.FIREBASE_EMULATOR = true;` antes de cargar la app. No lo dejes activado en producción.

## Estructura

```text
index.html           Interfaz y diálogos
styles.css           Diseño responsive, claro/oscuro
bottom-nav.css       Barra de navegación inferior (componente)
app.js               Lógica, almacenamiento, cálculos y sincronización
bottom-nav.js        Lógica de la barra de navegación inferior
firebase-config.js   Configuración de Firebase (vacía por defecto)
firestore.rules      Reglas de seguridad por usuario
firebase.json        Configuración de despliegue de reglas
vercel.json          Configuración de despliegue en Vercel
.vercelignore        Archivos que no se suben a Vercel
manifest.json        Configuración PWA
sw.js                Service worker (offline)
icons/               Iconos de la app
vendor/firebase/     SDK de Firebase incluido en local
GLASMORFISMO.md      Guía de estilos de cristal usada como referencia
tests/               Pruebas de cálculos con Node
```

## Nota para futuras versiones

Si modificas archivos de la app y ya la habías desplegado, cambia `CACHE_NAME` en `sw.js` (por ejemplo de `mis-clases-v13` a `mis-clases-v14`) para que los dispositivos instalados descarguen la nueva versión.
