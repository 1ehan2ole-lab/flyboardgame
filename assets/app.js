/* Site logic: reads games from data.js or from browser storage saved by add.html. */
(function (global) {
  'use strict';

  var KEY = 'flyboardgame_data_v1';
  var FALLBACK = 'assets/covers/default.svg';

  function defaults() {
    return global.GAME_DATA || { site: {}, games: [] };
  }

  function read() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && Array.isArray(data.games)) return data;
      }
    } catch (e) {}
    return defaults();
  }

  function write(data) {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  }

  function reset() {
    try { global.localStorage.removeItem(KEY); } catch (e) {}
  }

  function games() { return read().games || []; }
  function site() { return read().site || {}; }
  function game(id) {
    var list = games();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function paragraphs(value) {
    return String(value || '').split(/\n\s*\n/).map(function (part) {
      return '<p>' + esc(part.trim()).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  function rows(pairs) {
    if (!pairs || !pairs.length) return '<p class="muted">Не указано</p>';
    return '<dl class="spec-list">' + pairs.map(function (pair) {
      return '<div class="spec-list__row"><dt>' + esc(pair[0]) + '</dt><dd>' + esc(pair[1]) + '</dd></div>';
    }).join('') + '</dl>';
  }

  function imageFallbacks(root) {
    var images = (root || document).querySelectorAll('img[data-fallback]');
    for (var i = 0; i < images.length; i++) {
      images[i].addEventListener('error', function () {
        if (this.getAttribute('src') !== FALLBACK) this.src = FALLBACK;
      });
    }
  }

  function initHome() {
    var grid = document.getElementById('gameGrid');
    if (!grid) return;

    var input = document.getElementById('searchInput');
    var count = document.getElementById('resultCount');
    var empty = document.getElementById('emptyState');
    var noGames = document.getElementById('noGames');
    var all = games();
    noGames.hidden = all.length !== 0;

    function setData(list) {
      all = list;
      noGames.hidden = all.length !== 0;
      render();
    }

    function render() {
      var query = (input.value || '').trim().toLowerCase();
      var list = all.filter(function (g) {
        var text = [g.title, g.short, g.description, g.genre, g.developer, g.year]
          .concat((g.info || []).map(function (p) { return p.join(' '); }))
          .join(' ').toLowerCase();
        return !query || text.indexOf(query) !== -1;
      });
      grid.innerHTML = list.map(function (g) {
        return '<div class="game-card">' +
          '<img src="' + esc(g.cover || FALLBACK) + '" alt="" data-fallback>' +
          '<div>' +
            '<h2><a href="game.html?id=' + encodeURIComponent(g.id) + '">' + esc(g.title) + '</a></h2>' +
            '<p>' + esc(g.short || g.description || '') + '</p>' +
            '<div class="meta">' + esc(g.genre || '') + (g.year ? ' · ' + esc(g.year) : '') + '</div>' +
          '</div>' +
        '</div>';
      }).join('');
      count.textContent = 'Найдено: ' + list.length;
      empty.hidden = list.length !== 0 || !all.length;
      grid.hidden = list.length === 0;
      imageFallbacks(grid);
    }

    input.addEventListener('input', render);
    render();
    if (global.DB && DB.enabled) {
      DB.games().then(setData).catch(function () {});
    }
  }

  function initGame() {
    var root = document.getElementById('gamePage');
    if (!root) return;

    var params = new URLSearchParams(global.location.search);
    var wanted = params.get('id');

    function show(item) {
      if (!item) {
        document.getElementById('notFound').hidden = false;
        return;
      }

    document.title = 'Скачать ' + item.title + ' | ' + (site().title || 'FlyBoardGame');
    document.getElementById('gTitle').textContent = item.title;
    document.getElementById('gMeta').textContent = [
      item.meta && item.meta.author ? 'BY ' + item.meta.author : '',
      item.meta && item.meta.published ? 'PUBLISHED ' + item.meta.published : '',
      item.meta && item.meta.updated ? 'UPDATED ' + item.meta.updated : ''
    ].filter(Boolean).join(' · ');
    document.getElementById('crumbTitle').textContent = item.title;

    var cover = document.getElementById('gCover');
    cover.src = item.cover || FALLBACK;
    cover.alt = item.title;
    document.getElementById('gDescription').innerHTML = paragraphs(item.description);
    document.getElementById('gShort').textContent = item.short || '';
    document.getElementById('gUpdate').textContent = item.updateText || '';

    var shots = document.getElementById('gShots');
    shots.innerHTML = (item.screenshots || []).map(function (src, i) {
      return '<img src="' + esc(src) + '" alt="Скриншот ' + (i + 1) + '" loading="lazy" data-fallback>';
    }).join('');
    shots.hidden = !(item.screenshots || []).length;

    document.getElementById('gInfo').innerHTML = rows(item.info);
    document.getElementById('gRequirements').innerHTML = rows(item.requirements);

    var important = document.getElementById('gImportant');
    important.querySelector('ul').innerHTML = (item.important || []).map(function (note) {
      return '<li>' + esc(note) + '</li>';
    }).join('');
    important.hidden = !(item.important || []).length;

    document.getElementById('gDownloadTitle').textContent = 'Скачать ' + item.title + ' бесплатно';
    var btn = document.getElementById('btnDownload');
    var url = item.download && (item.download.direct || item.download.torrent || item.download.url);
    if (url && url !== '#') btn.href = url;
    else {
      btn.href = '#';
      btn.classList.add('is-empty');
      btn.title = 'Ссылка не добавлена';
    }
    imageFallbacks(root);

      if (window.Auth && Auth.isAdmin()) {
        var actions = document.getElementById('adminGameActions');
        actions.hidden = false;
        document.getElementById('btnDeleteGame').addEventListener('click', function () {
          if (!global.confirm('Удалить игру «' + item.title + '» и все комментарии к ней?')) return;
          if (global.DB && DB.enabled) {
            DB.deleteGame(item.id).then(function () {
              global.location.href = 'index.html';
            }).catch(function (err) {
              global.alert('Не удалось удалить игру: ' + err.message);
            });
          } else {
            var data = read();
            data.games = (data.games || []).filter(function (g) { return g.id !== item.id; });
            if (write(data)) global.location.href = 'index.html';
            else global.alert('Не удалось удалить игру.');
          }
        });
      }
    }

    if (global.DB && DB.enabled) {
      DB.games().then(function (list) {
        var found = null;
        list.forEach(function (g) { if (g.id === wanted) found = g; });
        show(found);
      }).catch(function () { show(game(wanted)); });
    } else {
      show(game(wanted));
    }
  }

  function init() {
    initHome();
    initGame();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  global.GameStore = {
    KEY: KEY,
    defaults: defaults,
    read: read,
    write: write,
    reset: reset,
    games: games,
    game: game,
    site: site,
    esc: esc
  };
})(window);
