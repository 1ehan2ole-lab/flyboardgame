/* Comments under games. Uses Supabase when configured, otherwise this browser only. */
(function (global) {
  'use strict';

  var KEY = 'flyboardgame_comments_v1';

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function safeColor(value) {
    return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : '#d33';
  }

  function cleanTitle(value) {
    return String(value || '').replace(/<[^>]*>/g, '').trim();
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
    var auth = global.Auth;
    var user = auth ? auth.current() : null;
    var useDb = !!(global.DB && DB.enabled);
    var status = document.getElementById('commentStatus');

    function load() {
      if (useDb) {
        return DB.comments(id).then(function (rows) {
          return (rows || []).map(function (row) {
            var d = new Date(row.created_at);
            return {
              id: row.id,
              user: row.user_login,
              title: cleanTitle(row.title),
              titleColor: row.title_color,
              rawUser: row.user_login,
              ownerId: row.user_id,
              date: isNaN(d.getTime()) ? '' : d.toLocaleDateString('ru-RU'),
              text: row.text
            };
          });
        });
      }
      return Promise.resolve((read()[id] || []).map(function (c) {
        return Object.assign({}, c, { rawUser: c.user, title: cleanTitle(c.title), titleColor: c.titleColor || '#d33' });
      }));
    }

    function render() {
      load().then(function (items) {
        if (!items.length) {
          list.innerHTML = '<p class="muted">Комментариев пока нет.</p>';
          return;
        }
        list.innerHTML = items.map(function (c) {
          var isOwn = user && (c.ownerId ? c.ownerId === user.id : c.rawUser === user.login);
          var canDelete = user && (isOwn || (auth && auth.canModerate()));
          var del = canDelete ? ' <a href="#" class="comment-del" data-id="' + esc(c.id) + '">удалить</a>' : '';
          var badge = c.title
            ? '<span class="title-badge" style="color:' + safeColor(c.titleColor) + '">[' + esc(c.title) + ']</span> '
            : '';
          return '<div class="comment">' +
            '<div class="comment-head">' + badge + '<b>' + esc(c.user) + '</b> <span>' + esc(c.date) + '</span>' + del + '</div>' +
            '<div class="comment-text">' + esc(c.text).replace(/\n/g, '<br>') + '</div>' +
          '</div>';
        }).join('');
      }).catch(function () {
        list.innerHTML = '<p class="muted">Не удалось загрузить комментарии.</p>';
      });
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
      if (!text || !user) return;

      function done() {
        field.value = '';
        status.textContent = '';
        render();
      }

      if (useDb) {
        DB.addComment(id, text).then(done).catch(function (err) {
          status.textContent = 'Не удалось отправить: ' + err.message;
        });
        return;
      }
      var all = read();
      all[id] = all[id] || [];
      all[id].push({
        id: 'c' + Date.now().toString(36),
        user: user.login,
        text: text,
        date: new Date().toLocaleDateString('ru-RU')
      });
      if (!save(all)) {
        status.textContent = 'Не удалось сохранить комментарий.';
        return;
      }
      done();
    });

    list.addEventListener('click', function (e) {
      var link = e.target.closest('.comment-del');
      if (!link) return;
      e.preventDefault();
      if (!global.confirm('Удалить комментарий?')) return;
      var cid = link.getAttribute('data-id');

      if (useDb) {
        DB.deleteComment(cid).then(render).catch(function (err) {
          status.textContent = 'Не удалось удалить: ' + err.message;
        });
        return;
      }
      var all = read();
      all[id] = (all[id] || []).filter(function (c) { return c.id !== cid; });
      save(all);
      render();
    });

    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
