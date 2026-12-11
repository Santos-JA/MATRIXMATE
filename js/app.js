(() => {
  'use strict';

  const appShell = document.querySelector('.app-shell');
  const sidebar = document.getElementById('sidebar');
  const menuToggle = document.getElementById('menuToggle');
  const mobileScrim = document.getElementById('mobileScrim');
  const displayModeSelect = document.getElementById('displayModeSelect');

  function closeMobileSidebar() {
    sidebar.classList.remove('mobile-open');
    mobileScrim.classList.remove('show');
  }

  function navigateTo(pageName) {
    const target = document.getElementById(`page-${pageName}`);
    if (!target) return;

    document.querySelectorAll('.page-view').forEach(page => page.classList.remove('active'));
    target.classList.add('active');

    document.querySelectorAll('[data-page]').forEach(control => {
      if (control.classList.contains('nav-item')) {
        control.classList.toggle('active', control.dataset.page === pageName);
      }
    });

    closeMobileSidebar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.addEventListener('click', event => {
    const pageControl = event.target.closest('[data-page]');
    if (pageControl) {
      event.preventDefault();
      navigateTo(pageControl.dataset.page);
    }
  });

  menuToggle.addEventListener('click', () => {
    if (window.matchMedia('(max-width: 680px)').matches) {
      sidebar.classList.toggle('mobile-open');
      mobileScrim.classList.toggle('show');
    }
  });

  mobileScrim.addEventListener('click', closeMobileSidebar);

  window.addEventListener('resize', () => {
    if (!window.matchMedia('(max-width: 680px)').matches) closeMobileSidebar();
  });

  if (displayModeSelect) {
    displayModeSelect.addEventListener('change', () => {
      const mode = displayModeSelect.value === 'decimal' ? 'decimal' : 'fraction';
      document.dispatchEvent(new CustomEvent('matrixmate:display-mode', { detail: { mode } }));
    });
  }
})();
