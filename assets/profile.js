/* Personal cabinet: change your nickname. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function init() {
    var user = window.Auth && Auth.current();
    if (!user) {
      $('noAccess').hidden = false;
      $('profileForm').hidden = true;
      return;
    }

    $('profileEmail').value = user.email || '';
    $('nickInput').value = user.login || '';
    $('profileTitle').value = user.title || '(не задана)';
    $('profileRole').value = user.role === 'admin' ? 'Администратор' : user.role === 'mod' ? 'Модератор' : 'Пользователь';

    $('profileForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var nick = $('nickInput').value.trim();
      var status = $('profileStatus');
      if (nick.length < 2) {
        status.textContent = 'Ник — минимум 2 символа.';
        status.className = 'form-status error';
        return;
      }

      function done() {
        DB.refresh().then(function () {
          Auth.refresh();
          status.textContent = 'Ник сохранён';
          status.className = 'form-status ok';
        });
      }

      if (window.DB && DB.enabled) {
        DB.setNickname(nick).then(done).catch(function (err) {
          status.textContent = err.message.indexOf('duplicate') !== -1
            ? 'Этот ник уже занят.'
            : 'Не удалось сохранить: ' + err.message;
          status.className = 'form-status error';
        });
        return;
      }

      var users = Auth.users();
      users.forEach(function (u) { if (u.login === user.login) u.login = nick; });
      try {
        localStorage.setItem(Auth.USERS_KEY, JSON.stringify(users));
        localStorage.setItem(Auth.SESSION_KEY, nick);
        Auth.refresh();
        status.textContent = 'Ник сохранён';
        status.className = 'form-status ok';
      } catch (err) {
        status.textContent = 'Не удалось сохранить ник.';
        status.className = 'form-status error';
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
