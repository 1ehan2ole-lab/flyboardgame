/* Admin page: roles, permissions and custom titles shown in [brackets]. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function rowHtml(user) {
    var self = Auth.current() && Auth.current().user_id === user.id;
    return '<div class="user-row" data-id="' + esc(user.id) + '">' +
      '<div class="user-row__name">' + esc(user.login) + '</div>' +
      '<div class="user-row__fields">' +
        '<div class="field"><label>Должность (в скобках)</label>' +
          '<input type="text" class="user-title" value="' + esc(user.title || '') + '" placeholder="Например, Модератор"></div>' +
        '<div class="field"><label>Цвет приставки</label>' +
          '<input type="color" class="user-color" value="' + (/^#[0-9a-f]{6}$/i.test(user.title_color || '') ? user.title_color : '#d33') + '"></div>' +
        '<div class="field"><label>Роль</label>' +
          '<select class="user-role">' +
            '<option value="user"' + (user.role === 'user' ? ' selected' : '') + '>Пользователь</option>' +
            '<option value="mod"' + (user.role === 'mod' ? ' selected' : '') + '>Модератор</option>' +
            '<option value="admin"' + (user.role === 'admin' ? ' selected' : '') + '>Администратор</option>' +
          '</select></div>' +
        '<label class="user-check"><input type="checkbox" class="can-add"' + (user.can_add_games ? ' checked' : '') + '> добавлять игры</label>' +
        '<label class="user-check"><input type="checkbox" class="can-mod"' + (user.can_delete_comments ? ' checked' : '') + '> удалять комментарии</label>' +
      '</div>' +
      '<div class="user-row__actions"><button class="btn btn--small btn--primary" type="button">Сохранить</button>' +
      (self ? '<span class="muted">это ты</span>' : '') + '<span class="form-status"></span></div>' +
    '</div>';
  }

  function init() {
    if (!window.Auth || !Auth.isAdmin()) {
      $('noAccess').hidden = false;
      return;
    }

    var list = $('userList');
    DB.profiles().then(function (users) {
      list.innerHTML = users.map(rowHtml).join('');
    }).catch(function (err) {
      list.innerHTML = '<p class="form-status error">Не удалось загрузить пользователей: ' + err.message + '</p>';
    });

    list.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var row = btn.closest('.user-row');
      var patch = {
        login: row.querySelector('.user-row__name').textContent.trim(),
        title: row.querySelector('.user-title').value.replace(/<[^>]*>/g, '').trim(),
        role: row.querySelector('.user-role').value,
        title_color: row.querySelector('.user-color').value,
        can_add_games: row.querySelector('.can-add').checked,
        can_delete_comments: row.querySelector('.can-mod').checked
      };
      var statusEl = row.querySelector('.form-status');
      statusEl.textContent = 'Сохранение...';
      DB.updateProfile(row.getAttribute('data-id'), patch).then(function () {
        statusEl.textContent = 'Сохранено';
        statusEl.className = 'form-status ok';
        return DB.refresh().then(function () { Auth.refresh(); });
      }).catch(function (err) {
        statusEl.textContent = err.message;
        statusEl.className = 'form-status error';
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
