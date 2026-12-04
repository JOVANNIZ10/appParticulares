'use strict';

/*
 * Configuración de Firebase.
 *
 * La app usa la SDK compat incluida en vendor/firebase/, por eso la
 * configuración se expone en window.FIREBASE_CONFIG y no con import/export.
 *
 * La apiKey de Firebase es pública: la seguridad real la dan las reglas de
 * Firestore y la autenticación. No pongas aquí contraseñas ni claves privadas.
 *
 * Si dejas los valores vacíos, la app sigue funcionando solo con localStorage.
 */
window.FIREBASE_CONFIG = window.FIREBASE_CONFIG || {
  apiKey: 'AIzaSyCYLALl2z_6W-cSwbSegAH4imcWW8IuA2c',
  authDomain: 'particulares-5ecd2.firebaseapp.com',
  projectId: 'particulares-5ecd2',
  storageBucket: 'particulares-5ecd2.firebasestorage.app',
  messagingSenderId: '495632286419',
  appId: '1:495632286419:web:6e8de414c659afecf0ca26',
};
