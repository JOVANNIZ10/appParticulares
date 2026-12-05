'use strict';

/* ==========================================================================
   Barra de navegación inferior · Componente independiente
   Se inyecta sola en el DOM y reutiliza las acciones que ya existen en la app.
   Para cambiar las secciones, edita NAV_ITEMS, ACTION_BY_ITEM y DIALOG_BY_ITEM.
   ========================================================================== */

(() => {
  const ICONS = {
    home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    users:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    database:
      '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v6c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 11v6c0 1.66 4.03 3 9 3s9-1.34 9-3v-6"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  };

  const NAV_ITEMS = [
    { id: 'home', label: 'Inicio', icon: 'home' },
    { id: 'students', label: 'Alumnos', icon: 'users' },
    { id: 'create', label: 'Añadir clase', icon: 'plus', create: true },
    { id: 'data', label: 'Datos', icon: 'database' },
    { id: 'account', label: 'Cuenta', icon: 'cloud' },
  ];

  const ACTION_BY_ITEM = {
    students: '[data-action="manage-students"]',
    data: '[data-action="open-data"]',
    account: '[data-action="open-account"]',
  };

  const DIALOG_BY_ITEM = {
    students: 'studentsDialog',
    data: 'dataDialog',
    account: 'accountDialog',
  };

  let nav = null;

  function iconMarkup(name) {
    return `<svg class="bottom-nav__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
  }

  function buildNav() {
    if (nav || document.querySelector('.bottom-nav')) return;

    nav = document.createElement('nav');
    nav.className = 'bottom-nav';
    nav.setAttribute('aria-label', 'Navegación principal');
    nav.innerHTML = NAV_ITEMS.map((item) => {
      const className = item.create ? 'bottom-nav__create' : 'bottom-nav__item';
      const dot =
        item.id === 'account'
          ? '<span class="bottom-nav__dot" data-nav-dot hidden aria-hidden="true"></span>'
          : '';
      return `<button class="${className}" type="button" data-nav-item="${item.id}" aria-label="${item.label}">${iconMarkup(item.icon)}${dot}</button>`;
    }).join('');

    document.body.appendChild(nav);
    document.body.classList.add('has-bottom-nav');

    nav.addEventListener('click', handleNavClick);
    document.addEventListener('click', handleTriggerClick);

    Object.values(DIALOG_BY_ITEM).forEach((dialogId) => {
      const dialog = document.getElementById(dialogId);
      if (dialog) dialog.addEventListener('close', scheduleActiveSync);
    });

    setActive('home');
    bindCloudIndicator();
  }

  function handleNavClick(event) {
    const button = event.target.closest('[data-nav-item]');
    if (!button) return;

    const id = button.dataset.navItem;

    if (id === 'home') {
      goHome();
      return;
    }

    if (id === 'create') {
      clickExisting('#addClassButton');
      return;
    }

    setActive(id);
    clickExisting(ACTION_BY_ITEM[id]);
  }

  function handleTriggerClick(event) {
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;

    switch (trigger.dataset.action) {
      case 'manage-students':
      case 'add-student':
        setActive('students');
        break;
      case 'open-data':
        setActive('data');
        break;
      case 'open-account':
        setActive('account');
        break;
      default:
        break;
    }
  }

  function goHome() {
    const backButton = document.querySelector(
      '#childDetailSection:not([hidden]) [data-action="show-all"]',
    );

    if (backButton) {
      backButton.click();
    } else {
      const allChip = document.querySelector('#childFilters [data-action="show-all"]');
      if (allChip && !allChip.classList.contains('is-active')) allChip.click();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    setActive('home');
  }

  function clickExisting(selector) {
    const element = selector ? document.querySelector(selector) : null;
    if (element && !element.disabled) element.click();
  }

  function setActive(id) {
    if (!nav) return;

    nav.querySelectorAll('[data-nav-item]').forEach((button) => {
      const isActive = button.dataset.navItem === id;
      button.classList.toggle('is-active', isActive);
      if (isActive) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  function bindCloudIndicator() {
    const accountButton = document.getElementById('accountButton');
    const cloudDot = document.getElementById('cloudStatusDot');
    const navAccount = nav.querySelector('[data-nav-item="account"]');
    const navDot = navAccount?.querySelector('[data-nav-dot]');
    if (!navAccount || !navDot) return;

    const statusClasses = ['is-busy', 'is-offline', 'is-error', 'is-conflict'];

    function sync() {
      if (accountButton) {
        statusClasses.forEach((className) => {
          navAccount.classList.toggle(className, accountButton.classList.contains(className));
        });
        const label = accountButton.getAttribute('aria-label');
        if (label) navAccount.setAttribute('aria-label', label);
      }
      navDot.hidden = cloudDot ? cloudDot.hidden : true;
    }

    sync();

    const observer = new MutationObserver(sync);
    if (accountButton) {
      observer.observe(accountButton, { attributes: true, attributeFilter: ['class', 'aria-label'] });
    }
    if (cloudDot) {
      observer.observe(cloudDot, { attributes: true, attributeFilter: ['hidden'] });
    }
  }

  function syncActiveFromDialogs() {
    for (const [id, dialogId] of Object.entries(DIALOG_BY_ITEM)) {
      const dialog = document.getElementById(dialogId);
      if (dialog && dialog.open) {
        setActive(id);
        return;
      }
    }
    setActive('home');
  }

  function scheduleActiveSync() {
    // Espera a que termine la tarea actual: al cambiar de Datos a Cuenta,
    // el diálogo de Datos se cierra antes de abrir el de Cuenta.
    window.setTimeout(syncActiveFromDialogs, 0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildNav, { once: true });
  } else {
    buildNav();
  }
})();
