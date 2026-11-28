/* Comments under each game, stored in this browser. */
(function (global) {
  'use strict';

  var KEY = 'flyboardgame_comments_v1';

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function read() {
    try {
      var raw = global.localStorage.getItem(KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && typeof data === 'object') return data;
      }
    } catch (e) {}
    return {};
  }

  function save(data) {
    try { global.localStorage.setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { return false; }
  }

  function init() {
    var list = document.getElementById('commentList');
    if (!list) return;

    var id = new URLSearchParams(global.location.search).get('id') || '';
    var data = read();
    data[id] = data[id] || [];
    var auth = global.Auth;
    var user = auth ? auth.current() : null;

    function render() {
      var items = read()[id] || [];
      if (!items.length) {
        list.innerHTML = '<p class="muted">Комментариев пока нет.</p>';
        return;
      }
      list.innerHTML = items.map(function (c) {
        var canDelete = user && (user.login === c.user || user.role === 'admin');
        var del = canDelete ? ' <a href="#" class="comment-del" data-id="' + esc(c.id) + '">удалить</a>' : '';
        return '<div class="comment">' +
          '<div class="comment-head"><b>' + esc(c.user) + '</b> <span>' + esc(c.date) + '</span>' + del + '</div>' +
          '<div class="comment-text">' + esc(c.text).replace(/\n/g, '<br>') + '</div>' +
        '</div>';
      }).join('');
    }

    var form = document.getElementById('commentForm');
    var guest = document.getElementById('commentGuest');
    if (!user) {
      form.hidden = true;
      guest.hidden = false;
    } else {
      guest.hidden = true;
      form.hidden = false;
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var field = document.getElementById('commentText');
      var text = field.value.trim();
      if (!text) return;
      var all = read();
      all[id] = all[id] || [];
      all[id].push({
        id: 'c' + Date.now().toString(36),
        user: user.login,
        text: text,
        date: new Date().toLocaleDateString('ru-RU')
      });
      if (!save(all)) {
        document.getElementById('commentStatus').textContent = 'Не удалось сохранить комментарий.';
        return;
      }
      field.value = '';
      document.getElementById('commentStatus').textContent = '';
      render();
    });

    list.addEventListener('click', function (e) {
      var link = e.target.closest('.comment-del');
      if (!link) return;
      e.preventDefault();
      if (!global.confirm('Удалить комментарий?')) return;
      var all = read();
      all[id] = (all[id] || []).filter(function (c) { return c.id !== link.getAttribute('data-id'); });
      save(all);
      render();
    });

    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
