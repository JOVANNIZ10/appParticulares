'use strict';

/*
 * Configuración de Firebase.
 *
 * 1. Crea un proyecto en https://console.firebase.google.com
 * 2. Añade una app web al proyecto.
 * 3. Copia aquí los valores de "firebaseConfig".
 * 4. Activa Authentication > Correo electrónico/contraseña.
 * 5. Crea Firestore Database y publica las reglas de firestore.rules.
 *
 * La apiKey de Firebase es pública: la seguridad real la dan las reglas de
 * Firestore y la autenticación. No pongas aquí contraseñas ni claves privadas.
 *
 * Si dejas los valores vacíos, la app sigue funcionando solo con localStorage.
 */
window.FIREBASE_CONFIG = window.FIREBASE_CONFIG || {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};
