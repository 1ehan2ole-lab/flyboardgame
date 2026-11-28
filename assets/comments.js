/* Comments, replies and title badges. Uses Supabase when configured. */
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
    var form = document.getElementById('commentForm');
    var field = document.getElementById('commentText');
    var cancel = document.getElementById('replyCancel');
    var replyTo = null;
    var defaultPlaceholder = field.placeholder;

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
              parentId: row.parent_id || null,
              date: isNaN(d.getTime()) ? '' : d.toLocaleDateString('ru-RU'),
              text: row.text
            };
          });
        });
      }
      return Promise.resolve((read()[id] || []).map(function (c) {
        return Object.assign({}, c, {
          rawUser: c.user, title: cleanTitle(c.title),
          titleColor: c.titleColor || '#d33', parentId: c.parentId || null
        });
      }));
    }

    function badge(c) {
      return c.title
        ? '<span class="title-badge" style="color:' + safeColor(c.titleColor) + '">[' + esc(c.title) + ']</span> '
        : '';
    }

    function nodeHtml(c, all) {
      var isOwn = user && (c.ownerId ? c.ownerId === user.id : c.rawUser === user.login);
      var canDelete = user && (isOwn || (auth && auth.canModerate()));
      var del = canDelete ? ' <a href="#" class="comment-del" data-id="' + esc(c.id) + '">удалить</a>' : '';
      var reply = user ? ' <a href="#" class="comment-reply" data-id="' + esc(c.id) + '" data-user="' + esc(c.user) + '">ответить</a>' : '';
      var children = all.filter(function (x) { return x.parentId === c.id; })
        .map(function (x) { return nodeHtml(x, all); }).join('');
      return '<div class="comment' + (c.parentId ? ' comment--child' : '') + '">' +
        '<div class="comment-head">' + badge(c) + '<b>' + esc(c.user) + '</b> <span>' + esc(c.date) + '</span>' + del + reply + '</div>' +
        '<div class="comment-text">' + esc(c.text).replace(/\n/g, '<br>') + '</div>' +
        (children ? '<div class="comment-children">' + children + '</div>' : '') +
      '</div>';
    }

    function render() {
      load().then(function (items) {
        if (!items.length) {
          list.innerHTML = '<p class="muted">Комментариев пока нет.</p>';
          return;
        }
        var roots = items.filter(function (c) { return !c.parentId; });
        list.innerHTML = roots.map(function (c) { return nodeHtml(c, items); }).join('');
      }).catch(function () {
        list.innerHTML = '<p class="muted">Не удалось загрузить комментарии.</p>';
      });
    }

    var guest = document.getElementById('commentGuest');
    if (!user) {
      form.hidden = true;
      guest.hidden = false;
    } else {
      guest.hidden = true;
      form.hidden = false;
    }

    function resetReply() {
      replyTo = null;
      field.placeholder = defaultPlaceholder;
      if (cancel) cancel.hidden = true;
    }

    if (cancel) {
      cancel.addEventListener('click', function () { resetReply(); field.focus(); });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = field.value.trim();
      if (!text || !user) return;

      function done() {
        field.value = '';
        status.textContent = '';
        resetReply();
        render();
      }

      if (useDb) {
        DB.addComment(id, text, replyTo).then(done).catch(function (err) {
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
        parentId: replyTo,
        date: new Date().toLocaleDateString('ru-RU')
      });
      if (!save(all)) {
        status.textContent = 'Не удалось сохранить комментарий.';
        return;
      }
      done();
    });

    list.addEventListener('click', function (e) {
      var replyLink = e.target.closest('.comment-reply');
      if (replyLink) {
        e.preventDefault();
        replyTo = replyLink.getAttribute('data-id');
        field.placeholder = 'Ответить: ' + replyLink.getAttribute('data-user');
        if (cancel) cancel.hidden = false;
        field.focus();
        return;
      }
      var delLink = e.target.closest('.comment-del');
      if (!delLink) return;
      e.preventDefault();
      if (!global.confirm('Удалить комментарий?')) return;
      var cid = delLink.getAttribute('data-id');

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
