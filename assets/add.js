/* "Добавить игру" page: no editor, just a form that creates the game page. */
(function () {
  'use strict';

  var Store = window.GameStore;
  var data = Store.read();
  var idEdited = false;
  var pendingRow = null;

  function $(id) { return document.getElementById(id); }

  var TRANSLIT = {
    'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z','и':'i','й':'y',
    'к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f',
    'х':'h','ц':'ts','ч':'ch','ш':'sh','щ':'sch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya'
  };

  function slug(value) {
    var source = String(value || '').toLowerCase().trim().replace(/\s+/g, '-');
    var out = '';
    for (var i = 0; i < source.length; i++) {
      var ch = source[i];
      if (TRANSLIT[ch] !== undefined) out += TRANSLIT[ch];
      else if (/[a-z0-9-]/.test(ch)) out += ch;
    }
    out = out.replace(/-+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    return out || 'game-' + Date.now().toString(36);
  }

  function status(message, ok, html) {
    var box = $('formStatus');
    if (html) box.innerHTML = message;
    else box.textContent = message;
    box.className = 'form-status' + (ok ? ' ok' : ok === false ? ' error' : '');
  }

  function makeRow(values, fields, withFile) {
    var row = document.createElement('div');
    row.className = 'repeat__row';
    for (var i = 0; i < fields; i++) {
      var input = document.createElement('input');
      input.type = 'text';
      if (fields === 2 && i === 0) input.className = 'label-cell';
      input.value = values && values[i] ? values[i] : '';
      input.placeholder = fields === 2 ? (i === 0 ? 'Название' : 'Значение') : 'Значение';
      row.appendChild(input);
    }
    if (withFile) {
      var fileBtn = document.createElement('button');
      fileBtn.type = 'button';
      fileBtn.textContent = 'Файл';
      fileBtn.title = 'Загрузить картинку с компьютера';
      row.appendChild(fileBtn);
    }
    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.textContent = '×';
    remove.title = 'Удалить строку';
    row.appendChild(remove);
    return row;
  }

  function fillRepeat(id, values, fields, withFile) {
    var box = $(id);
    box.innerHTML = '';
    var list = (Array.isArray(values) && values.length) ? values : [fields === 2 ? ['', ''] : ['']];
    list.forEach(function (value) { box.appendChild(makeRow(value, fields, withFile)); });
  }

  function readRepeat(id, fields) {
    var rows = $(id).querySelectorAll('.repeat__row');
    var result = [];
    for (var r = 0; r < rows.length; r++) {
      var inputs = rows[r].querySelectorAll('input[type="text"]');
      var values = [];
      for (var i = 0; i < fields; i++) values.push((inputs[i] ? inputs[i].value : '').trim());
      if (fields === 2) {
        if (values[0] || values[1]) result.push(values);
      } else if (values[0]) {
        result.push(values[0]);
      }
    }
    return result;
  }

  function setCoverPreview(url) {
    $('coverPreview').src = url || 'assets/covers/default.svg';
  }

  function clearForm() {
    ['fTitle','fId','fGenre','fYear','fVersion','fDeveloper','fShort','fDescription',
     'fUpdate','fCover','fTorrent','fDirect','fAuthor','fPublished','fUpdated'].forEach(function (id) {
      $(id).value = '';
    });
    fillRepeat('fScreens', [], 1, true);
    fillRepeat('fInfo', [], 2, false);
    fillRepeat('fRequirements', [], 2, false);
    fillRepeat('fImportant', [], 1, false);
    setCoverPreview('');
    idEdited = false;
  }

  function collect() {
    var title = $('fTitle').value.trim();
    var id = $('fId').value.trim() || slug(title);
    return {
      id: id,
      title: title,
      genre: $('fGenre').value.trim(),
      year: $('fYear').value.trim(),
      version: $('fVersion').value.trim(),
      developer: $('fDeveloper').value.trim(),
      cover: $('fCover').value.trim(),
      short: $('fShort').value.trim(),
      description: $('fDescription').value.trim(),
      updateText: $('fUpdate').value.trim(),
      screenshots: readRepeat('fScreens', 1),
      info: readRepeat('fInfo', 2),
      requirements: readRepeat('fRequirements', 2),
      important: readRepeat('fImportant', 1),
      download: {
        torrent: $('fTorrent').value.trim(),
        direct: $('fDirect').value.trim()
      },
      meta: {
        author: $('fAuthor').value.trim(),
        published: $('fPublished').value.trim() || new Date().toLocaleDateString('ru-RU'),
        updated: $('fUpdated').value.trim()
      }
    };
  }

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportData() {
    var payload = { site: data.site || Store.defaults().site || {}, games: data.games || [] };
    download('data.js', '/* Generated by FlyBoardGame. Replace assets/data.js with this file. */\nwindow.GAME_DATA = ' + JSON.stringify(payload, null, 2) + ';\n', 'text/javascript;charset=utf-8');
    status('Файл data.js скачан. Положи его в папку assets, чтобы опубликовать сайт.', true);
  }

  function loadImage(file, callback) {
    if (file.size > 1500000) {
      status('Картинка слишком большая (до 1,5 МБ).', false);
      return;
    }
    var reader = new FileReader();
    reader.onload = function () { callback(String(reader.result)); };
    reader.readAsDataURL(file);
  }

  function init() {
    if (!window.Auth || !Auth.canAddGames()) {
      document.getElementById('noAccess').hidden = false;
      document.getElementById('addForm').hidden = true;
      document.querySelector('.add-note').hidden = true;
      document.querySelector('.publish-note').hidden = true;
      return;
    }
    clearForm();

    $('addForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var game = collect();
      if (!game.title) {
        status('Введи название игры.', false);
        $('fTitle').focus();
        return;
      }
      function finish() {
        var link = '<a href="game.html?id=' + encodeURIComponent(game.id) + '">Открыть страницу игры</a>';
        clearForm();
        status('Игра «' + Store.esc(game.title) + '» добавлена. ' + link, true, true);
      }

      if (window.DB && DB.enabled) {
        DB.games().then(function (list) {
          if (list.some(function (g) { return g.id === game.id; })) {
            game.id = game.id + '-' + Date.now().toString(36).slice(-4);
          }
          return DB.addGame(game);
        }).then(finish).catch(function (err) {
          status('Не удалось добавить игру: ' + err.message, false);
        });
        return;
      }

      var exists = (data.games || []).some(function (g) { return g.id === game.id; });
      if (exists) game.id = game.id + '-' + Date.now().toString(36).slice(-4);
      data.games = data.games || [];
      data.games.unshift(game);
      if (!Store.write(data)) {
        status('Не удалось сохранить игру в браузере.', false);
        return;
      }
      finish();
    });

    $('btnClear').addEventListener('click', function () { clearForm(); status('Форма очищена.'); });
    $('btnExport').addEventListener('click', exportData);
    $('btnImport').addEventListener('click', function () { $('importFile').click(); });
    $('importFile').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var text = String(reader.result)
            .replace(/^\s*\/\*[\s\S]*?\*\//, '')
            .replace(/^\s*window\.GAME_DATA\s*=\s*/, '')
            .trim().replace(/;\s*$/, '');
          var parsed = JSON.parse(text);
          if (!parsed || !Array.isArray(parsed.games)) throw new Error('нет списка игр');
          data = parsed;
          Store.write(data);
          status('Загружено игр: ' + data.games.length, true);
        } catch (err) {
          status('Не удалось прочитать файл: ' + err.message, false);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.addEventListener('click', function (e) {
      var add = e.target.closest('[data-add]');
      if (add) {
        var boxId = add.getAttribute('data-add');
        $(boxId).appendChild(makeRow(null, parseInt(add.getAttribute('data-fields'), 10), boxId === 'fScreens'));
        return;
      }
      var fileBtn = e.target.closest('.repeat__row button:not(.remove)');
      if (fileBtn) {
        pendingRow = fileBtn.closest('.repeat__row');
        $('mediaFile').click();
        return;
      }
      var removeBtn = e.target.closest('.repeat__row .remove');
      if (removeBtn) removeBtn.closest('.repeat__row').remove();
    });

    $('fTitle').addEventListener('input', function () {
      if (!idEdited) $('fId').value = slug(this.value);
    });
    $('fId').addEventListener('input', function () { idEdited = true; });
    $('fCover').addEventListener('input', function () { setCoverPreview(this.value.trim()); });
    $('coverPreview').onerror = function () { this.src = 'assets/covers/default.svg'; };

    $('btnCoverFile').addEventListener('click', function () { $('coverFile').click(); });
    $('coverFile').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      loadImage(file, function (url) {
        $('fCover').value = url;
        setCoverPreview(url);
        status('Обложка загружена.', true);
      });
      e.target.value = '';
    });
    $('mediaFile').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      loadImage(file, function (url) {
        if (pendingRow) pendingRow.querySelector('input[type="text"]').value = url;
        status('Скриншот загружен.', true);
      });
      e.target.value = '';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
