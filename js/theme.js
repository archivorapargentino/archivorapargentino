(function () {
  var KEY = 'ara-theme';

  function updateLogo() {
    var logo = document.querySelector('.nav-logo-img');
    if (logo) logo.src = document.documentElement.getAttribute('data-theme') === 'dark' ? 'img/logo-color.png' : 'img/logo-negro.png';
  }

  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { }
  var current = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', current);

  document.addEventListener('DOMContentLoaded', function () {
    updateLogo();
    var btn = document.getElementById('themeToggle');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      updateLogo();
      try { localStorage.setItem(KEY, next); } catch (e) { }
    });
  });
})();
