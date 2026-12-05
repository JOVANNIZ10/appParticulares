# Glasmorfismo (liquid glass): guía de estilos

Estilos de cristal usados en la navbar y en el modal de oferta de Pules Garbi Auto. Los valores son los del proyecto, copiados tal cual, para reutilizarlos en otra web.

> Probado en Chrome de escritorio y móvil. Safari y Firefox no están comprobados en este proyecto.

## Índice

1. Receta base
2. Valores de referencia (modo oscuro y claro)
3. Navbar
4. Modal y paneles
5. Compatibilidad
6. Accesibilidad y rendimiento
7. Problemas que tuvimos
8. Checklist para la otra web

## 1. Receta base

El efecto cristal combina cinco capas sobre un elemento:

| Capa | Propiedad | Para qué sirve |
|---|---|---|
| Tinte | `background` con alfa entre 0.5 y 0.9 | Da cuerpo y contraste al texto |
| Desenfoque | `backdrop-filter: blur(20px) saturate(180%)` | Difumina y satura lo que hay detrás |
| Borde | `border: 1px solid rgba(255, 255, 255, 0.12)` | Marca el contorno con un trazo fino |
| Brillo interior | `box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.15)` | Simula el borde superior iluminado |
| Sombra | `box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45)` | Separa el cristal del fondo |

El cristal necesita contenido detrás (imagen, color o texto). Sobre un fondo liso casi no se nota.

## 2. Valores de referencia

| Token | Modo oscuro | Modo claro |
|---|---|---|
| Tinte de la navbar | `rgba(0, 0, 0, 0.55)` | `rgba(255, 255, 255, 0.6)` |
| Desenfoque de la navbar | `blur(20px) saturate(180%)` | Igual |
| Borde de la navbar | `1px solid rgba(255, 255, 255, 0.12)` | `1px solid rgba(0, 0, 0, 0.1)` |
| Brillo y sombra de la navbar | `inset 0 1px 0 rgba(255, 255, 255, 0.15)`, `0 8px 32px rgba(0, 0, 0, 0.45)` | `inset 0 1px 0 rgba(255, 255, 255, 0.8)`, `0 8px 32px rgba(0, 0, 0, 0.12)` |
| Radio de la navbar | `999px` (pastilla) | Igual |
| Overlay del modal | `rgba(0, 0, 0, 0.5)` + `blur(8px)` | `rgba(235, 235, 235, 0.55)` + `blur(8px)` |
| Panel del modal | `rgba(10, 10, 10, 0.8)` + `blur(24px) saturate(180%)` | `rgba(255, 255, 255, 0.86)` + `blur(24px) saturate(180%)` |
| Borde del panel | `1px solid rgba(255, 255, 255, 0.14)` | `1px solid rgba(0, 0, 0, 0.1)` |
| Brillo y sombra del panel | `inset 0 1px 0 rgba(255, 255, 255, 0.18)`, `0 24px 80px rgba(0, 0, 0, 0.6)` | `inset 0 1px 0 rgba(255, 255, 255, 0.9)`, `0 24px 80px rgba(0, 0, 0, 0.18)` |
| Radio del panel | `28px` (`24px` en móvil) | Igual |
| Halo decorativo | `rgba(125, 211, 252, 0.18)` (azul hielo) | `rgba(3, 105, 161, 0.1)` |
| Texto | `#ffffff` | `#0a0a0a` |
| Fallback sin blur (panel) | `rgba(10, 10, 10, 0.96)` | `rgba(255, 255, 255, 0.97)` |

El tinte es lo que garantiza la legibilidad; el desenfoque solo suaviza el fondo. Si el fondo tiene imágenes muy claras, sube el alfa del tinte antes que quitar el blur.

## 3. Navbar

El cristal va en el pseudo-elemento `::before` y no en el `<header>`. Así el contenido de la barra queda nítido y el tinte va por separado.

### HTML

```html
<header class="header">
  <div class="logo">
    <a href="/"><img src="logo.webp" alt="Logo"></a>
  </div>
  <nav class="navigation">
    <ul>
      <li><a href="#inicio">Inicio</a></li>
      <li><a href="#servicios">Servicios</a></li>
    </ul>
  </nav>
  <a class="contact-button" href="#contacto">Contáctanos</a>
</header>
```

### CSS (modo oscuro)

```css
.header {
  position: sticky;
  top: 16px;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  box-sizing: border-box;
  width: calc(100% - 40px);
  max-width: 1200px;
  margin: 16px auto;
  padding: 18px 16px;
  border-radius: 999px;
  background-color: transparent;
  isolation: isolate;
}

.header::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: rgba(0, 0, 0, 0.55);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.15),
              0 8px 32px rgba(0, 0, 0, 0.45);
}

/* Debe ir en un bloque aparte (ver "Compatibilidad"). */
@supports (backdrop-filter: blur(1px)) {
  .header::before {
    backdrop-filter: blur(20px) saturate(180%);
  }
}
```

### CSS (modo claro)

Solo si tu web tiene modo claro con `<html data-theme="light">`:

```css
[data-theme="light"] .header::before {
  background: rgba(255, 255, 255, 0.6);
  border-color: rgba(0, 0, 0, 0.1);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.8),
              0 8px 32px rgba(0, 0, 0, 0.12);
}

/* Si el logo es blanco, se invierte para verse en claro. */
[data-theme="light"] .logo img {
  filter: invert(1);
}

[data-theme="light"] .navigation a {
  color: #0a0a0a;
}

[data-theme="light"] .contact-button,
[data-theme="light"] .theme-toggle {
  color: #0a0a0a;
  border-color: #0a0a0a;
}

[data-theme="light"] .contact-button:hover {
  background-color: #0a0a0a;
  color: #ffffff;
}
```

### Notas

- `position: sticky` crea el bloque de referencia para el `::before`. Si cambias a `static`, añade `position: relative`.
- `isolation: isolate` mantiene el `z-index: -1` del `::before` dentro de la barra: queda por encima del fondo de la página y por debajo de su contenido.
- Los iconos del botón de tema usan `stroke="currentColor"`, así que cambian con `color`. Un icono con `stroke="#ffffff"` fijo en el SVG no cambia: usa `currentColor` o fija `stroke` en CSS para modo claro.
- El menú desplegable móvil **no es cristal**. Es un fondo sólido (`#000` en oscuro y `#ffffff` en claro) para que el texto se lea sobre cualquier imagen.
- Por debajo de 1024 px la navegación completa no cabe en la pastilla. Sustitúyela por un menú hamburguesa.

## 4. Modal y paneles

Un overlay a pantalla completa con un panel de cristal encima.

### HTML

```html
<div class="promo-overlay">
  <div class="promo-modal" role="dialog" aria-modal="true" aria-labelledby="promo-title" tabindex="-1">
    <button type="button" class="promo-close" aria-label="Cerrar">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </button>
    <h2 class="promo-title" id="promo-title">Título de la oferta</h2>
    <p class="promo-description">Texto breve.</p>
    <a class="promo-cta" href="#">Acción principal</a>
    <button type="button" class="promo-dismiss">Ahora no</button>
  </div>
</div>
```

### CSS (modo oscuro)

```css
.promo-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.5);
  -webkit-backdrop-filter: blur(8px);
}

.promo-modal {
  position: relative;
  isolation: isolate;
  width: min(460px, 100%);
  max-height: calc(100dvh - 48px);
  overflow-x: clip;
  overflow-y: auto;
  padding: 34px 32px 26px;
  border-radius: 28px;
  background: rgba(10, 10, 10, 0.8);
  -webkit-backdrop-filter: blur(24px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18),
              0 24px 80px rgba(0, 0, 0, 0.6);
  color: #ffffff;
  text-align: center;
}

/* Halo decorativo dentro del cristal. */
.promo-modal::before {
  content: "";
  position: absolute;
  z-index: -1;
  top: -45%;
  left: -20%;
  width: 140%;
  height: 90%;
  background: radial-gradient(ellipse at center, rgba(125, 211, 252, 0.18) 0%, transparent 65%);
  pointer-events: none;
}

/* Debe ir en un bloque aparte (ver "Compatibilidad"). */
@supports (backdrop-filter: blur(1px)) {
  .promo-overlay {
    backdrop-filter: blur(8px);
  }

  .promo-modal {
    backdrop-filter: blur(24px) saturate(180%);
  }
}

/* Sin soporte de blur: panel más opaco para que el texto se lea. */
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .promo-modal {
    background: rgba(10, 10, 10, 0.96);
  }
}

.promo-modal:focus {
  outline: none;
}

/* Botón de cerrar de cristal. */
.promo-close {
  position: absolute;
  top: 16px;
  right: 16px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.75);
  cursor: pointer;
  transition: background-color 0.25s ease, border-color 0.25s ease, color 0.25s ease;
}

.promo-close:hover {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.3);
  color: #ffffff;
}
```

### CSS (modo claro)

```css
[data-theme="light"] .promo-overlay {
  background: rgba(235, 235, 235, 0.55);
}

[data-theme="light"] .promo-modal {
  background: rgba(255, 255, 255, 0.86);
  border-color: rgba(0, 0, 0, 0.1);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9),
              0 24px 80px rgba(0, 0, 0, 0.18);
  color: #0a0a0a;
}

[data-theme="light"] .promo-modal::before {
  background: radial-gradient(ellipse at center, rgba(3, 105, 161, 0.1) 0%, transparent 65%);
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  [data-theme="light"] .promo-modal {
    background: rgba(255, 255, 255, 0.97);
  }
}

[data-theme="light"] .promo-close {
  border-color: rgba(0, 0, 0, 0.12);
  background: rgba(0, 0, 0, 0.04);
  color: rgba(10, 10, 10, 0.6);
}

[data-theme="light"] .promo-close:hover {
  border-color: rgba(0, 0, 0, 0.24);
  background: rgba(0, 0, 0, 0.08);
  color: #0a0a0a;
}
```

### Notas

- El overlay es `position: fixed` con `z-index` 2000, por encima de la navbar (1000).
- El halo sobresale del panel por su `inset` negativo. Por eso el panel lleva `overflow-x: clip`: sin esa línea aparece una barra horizontal dentro del modal.
- Al abrir, bloquea el scroll de fondo con `overflow: hidden` en `html` y `body`, y restaura el valor anterior al cerrar. Se cierra con Escape y con clic fuera del panel. Mueve el foco al diálogo y no lo deja salir mientras está abierto.
- Si usas Lenis u otro scroll suave, marca el overlay con `data-lenis-prevent` para que la rueda no mueva la página de fondo.
- Si la página se prerenderiza (HTML estático), no abras el modal durante el prerender. Si no, el HTML estático sale con el modal abierto y el scroll bloqueado.

## 5. Compatibilidad

- **Escribe siempre las dos versiones:** `-webkit-backdrop-filter` en la regla principal y `backdrop-filter` dentro de `@supports (backdrop-filter: blur(1px))`.
- **Por qué:** en este proyecto, al minificar con Vite, la versión estándar se eliminaba cuando iba en la misma regla que la prefijada. El navbar se veía sin blur en Chrome. El bloque `@supports` aparte lo evita.
- **Safari:** la versión sin prefijo funciona desde Safari 18. Las anteriores necesitan `-webkit-`, por eso se mantienen las dos.
- **Fallback:** el panel del modal sube su opacidad si el navegador no tiene blur. La navbar del proyecto no tiene fallback. Si quieres añadirlo:

```css
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .header::before {
    background: rgba(0, 0, 0, 0.9);
  }
}
```

- **Comprobación rápida** en la consola del navegador:

```js
getComputedStyle(document.querySelector('.header'), '::before').backdropFilter
// Debe devolver "blur(20px) saturate(1.8)". Si devuelve "none", la propiedad se ha perdido.
```

Hazla con la build de producción (`npm run build` y `npm run preview`), no solo en desarrollo: el problema aparece al minificar.

## 6. Accesibilidad y rendimiento

- **Movimiento reducido:** el cristal no tiene animación. Si animas la entrada del panel, desactívala con `@media (prefers-reduced-motion: reduce)`.
- **No animes `backdrop-filter`:** es caro de repintar. Anima `opacity` y `transform`.
- **Pocos elementos con blur:** el proyecto solo tiene la navbar y el overlay del modal. En móvil, cada área grande con blur cuesta mucho. No pongas cristal en listas o tarjetas largas.
- **Contenedores:** evita `filter`, `opacity` menor que 1, `mask` o `clip-path` en un ancestro de la navbar. El navegador puede dejar de ver el fondo que hay detrás.
- **Framework:** el CSS no depende de React ni de otro framework. Solo necesita las clases del HTML.

## 7. Problemas que tuvimos

| Problema | Causa | Solución |
|---|---|---|
| El blur no se veía en Chrome (build de producción) | El minificador eliminaba `backdrop-filter` estándar | Bloque `@supports` aparte |
| Barra horizontal dentro del modal | El halo sobresale del panel | `overflow-x: clip` en el panel |
| Botón del modal desbordado a la derecha | `width: 100%` más `padding` | `box-sizing: border-box` |
| Iconos que no cambian a negro en modo claro | `stroke="#ffffff"` fijo en el SVG | `stroke="currentColor"` o fijar `stroke` en CSS para modo claro |
| Navbar que se sale entre 769 y 1023 px | La navegación completa no cabe | Menú hamburguesa por debajo de 1024 px |
| Cabecera y hero que parpadean al cargar | React los montaba con `opacity: 0` y los animaba otra vez | Quitar la animación de entrada de `motion` en esos componentes |

## 8. Checklist para la otra web

1. Copia el HTML y el CSS de las secciones 3 y 4.
2. Si la web tiene modo claro, copia también los bloques `[data-theme="light"]`. Si no lo tiene, omítelos.
3. Comprueba que la navbar es `position: sticky` y que tiene contenido detrás al hacer scroll.
4. Confirma en la consola que `backdropFilter` no devuelve `none` con la build de producción.
5. Prueba en móvil, en modo claro y oscuro, y con `prefers-reduced-motion` activo.
6. Revisa el contraste del texto sobre los fondos reales de cada sección.
