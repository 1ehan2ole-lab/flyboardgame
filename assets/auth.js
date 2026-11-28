/* Simple local accounts: admin account + registered users. Data is stored in this browser. */
(function (global) {
  'use strict';

  var USERS_KEY = 'flyboardgame_users_v1';
  var SESSION_KEY = 'flyboardgame_session_v1';

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function hash(value) {
    var h = 5381;
    var str = String(value || '') + 'flyboard';
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function read() {
    try {
      var raw = global.localStorage.getItem(USERS_KEY);
      if (raw) {
        var list = JSON.parse(raw);
        if (Array.isArray(list)) return list;
      }
    } catch (e) {}
    return [];
  }

  function save(list) {
    try {
      global.localStorage.setItem(USERS_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      return false;
    }
  }

  function find(login) {
    var list = read();
    for (var i = 0; i < list.length; i++) {
      if (list[i].login === login) return list[i];
    }
    return null;
  }

  function current() {
    if (global.DB && DB.enabled) return DB.current();
    var name = null;
    try { name = global.localStorage.getItem(SESSION_KEY); } catch (e) {}
    return name ? find(name) : null;
  }

  function setSession(login) {
    try { global.localStorage.setItem(SESSION_KEY, login); } catch (e) {}
  }

  function register(login, password) {
    if (global.DB && DB.enabled) return DB.signUp(login, password);
    login = String(login || '').trim();
    password = String(password || '');
    if (login.length < 3) return { ok: false, error: 'Логин — минимум 3 символа.' };
    if (password.length < 4) return { ok: false, error: 'Пароль — минимум 4 символа.' };
    if (find(login)) return { ok: false, error: 'Такой логин уже занят.' };
    var list = read();
    list.push({
      login: login,
      pass: hash(password),
      role: 'user',
      created: new Date().toLocaleDateString('ru-RU')
    });
    if (!save(list)) return { ok: false, error: 'Не удалось сохранить аккаунт.' };
    setSession(login);
    renderNav();
    return { ok: true };
  }

  function login(name, password) {
    if (global.DB && DB.enabled) return DB.signIn(name, password);
    var user = find(String(name || '').trim());
    if (!user || user.pass !== hash(password)) {
      return { ok: false, error: 'Неправильный логин или пароль.' };
    }
    setSession(user.login);
    renderNav();
    return { ok: true };
  }

  function logout() {
    if (global.DB && DB.enabled) DB.signOut();
    else {
      try { global.localStorage.removeItem(SESSION_KEY); } catch (e) {}
    }
    renderNav();
  }

  function isAdmin() {
    var user = current();
    return !!(user && user.role === 'admin');
  }

  function canAddGames() {
    var user = current();
    return !!(user && (user.role === 'admin' || user.can_add_games));
  }

  function canModerate() {
    var user = current();
    return !!(user && (user.role === 'admin' || user.can_delete_comments));
  }

  function safeColor(value) {
    return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : '#d33';
  }

  function displayName(user) {
    if (!user) return '';
    var title = String(user.title || '').replace(/<[^>]*>/g, '').trim();
    var badge = title
      ? '<span class="title-badge" style="color:' + safeColor(user.title_color) + '">[' + esc(title) + ']</span> '
      : '';
    return badge + esc(user.login);
  }

  function renderNav() {
    var nav = document.getElementById('authNav');
    if (!nav) return;
    var user = current();
    if (!user) {
      nav.innerHTML = '<a href="login.html">Войти</a>';
      return;
    }
    var links = '<a href="profile.html">Кабинет</a>';
    if (canAddGames()) links += '<a href="add.html">Добавить игру</a>';
    if (isAdmin()) links += '<a href="users.html">Права</a>';
    nav.innerHTML = links +
      '<span class="nav-user">' + displayName(user) + '</span>' +
      '<a href="#" id="logoutLink">Выйти</a>';
    var out = document.getElementById('logoutLink');
    if (out) out.addEventListener('click', function (e) {
      e.preventDefault();
      logout();
      global.location.reload();
    });
  }

  function init() {
    if (global.DB && DB.enabled) {
      renderNav();
      DB.refresh().then(renderNav).catch(function () {});
      return;
    }
    var list = read();
    if (!list.length) {
      list.push({
        login: 'admin',
        pass: hash('admin123'),
        role: 'admin',
        created: new Date().toLocaleDateString('ru-RU')
      });
      save(list);
    }
    renderNav();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  global.Auth = {
    USERS_KEY: USERS_KEY,
    SESSION_KEY: SESSION_KEY,
    users: read,
    current: current,
    login: login,
    register: register,
    logout: logout,
    isAdmin: isAdmin,
    canAddGames: canAddGames,
    canModerate: canModerate,
    displayName: displayName,
    refresh: renderNav
  };
})(window);
