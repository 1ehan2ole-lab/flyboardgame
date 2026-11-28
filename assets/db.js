/* Supabase RPC client: nickname accounts, games and comments. No email auth. */
(function (global) {
  'use strict';

  var cfg = global.SUPABASE || {};
  var base = String(cfg.url || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
  var key = cfg.key || '';
  var enabled = !!(base && key);
  var TOKEN_KEY = 'flyboardgame_sb_session_v1';

  function makeHeaders() {
    return {
      'apikey': key,
      'Authorization': 'Bearer ' + key,
      'Content-Type': 'application/json'
    };
  }

  function request(path, options) {
    var opts = options || {};
    opts.headers = Object.assign(makeHeaders(), opts.headers || {});
    return fetch(base + path, opts).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
        if (!res.ok) {
          var message = (body && body.message) || (body && body.msg) || ('HTTP ' + res.status);
          var err = new Error(message);
          err.status = res.status;
          throw err;
        }
        return body;
      });
    });
  }

  function rpc(name, args) {
    return request('/rest/v1/rpc/' + name, {
      method: 'POST',
      body: JSON.stringify(args || {})
    });
  }

  function hashPassword(value) {
    var data = new TextEncoder().encode(String(value || ''));
    if (!global.crypto || !global.crypto.subtle) {
      return Promise.reject(new Error('Для входа нужна защищённая страница (HTTPS).'));
    }
    return global.crypto.subtle.digest('SHA-256', data).then(function (buf) {
      var hex = '';
      new Uint8Array(buf).forEach(function (byte) {
        hex += ('0' + byte.toString(16)).slice(-2);
      });
      return hex;
    });
  }

  function session() {
    try {
      var raw = global.localStorage.getItem(TOKEN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function store(value) {
    try {
      if (value) global.localStorage.setItem(TOKEN_KEY, JSON.stringify(value));
      else global.localStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }

  function shape(s) {
    if (!s) return null;
    return {
      token: s.token,
      id: s.id,
      nickname: s.nickname,
      login: s.nickname,
      email: s.nickname,
      role: s.role,
      title: s.title || '',
      title_color: s.title_color || '#d33',
      can_add_games: !!s.can_add_games,
      can_delete_comments: !!s.can_delete_comments
    };
  }

  function current() {
    return shape(session());
  }

  function refresh() {
    var s = session();
    if (!s) return Promise.resolve(null);
    return rpc('account_from_token', { p_token: s.token }).then(function (acc) {
      if (!acc || !acc.id) {
        store(null);
        return null;
      }
      var shaped = shape(Object.assign({}, s, acc));
      store(shaped);
      return shaped;
    }).catch(function () { return shape(s); });
  }

  function signUp(nickname, password) {
    return hashPassword(password).then(function (hash) {
      return rpc('register_account', { p_nickname: nickname, p_hash: hash });
    }).then(function () {
      return hashPassword(password);
    }).then(function (hash) {
      return rpc('login_account', { p_nickname: nickname, p_hash: hash });
    }).then(function (res) {
      var shaped = shape(res);
      store(shaped);
      return { ok: true };
    });
  }

  function signIn(nickname, password) {
    return hashPassword(password).then(function (hash) {
      return rpc('login_account', { p_nickname: nickname, p_hash: hash });
    }).then(function (res) {
      var shaped = shape(res);
      store(shaped);
      return { ok: true };
    });
  }

  function signOut() {
    var s = session();
    store(null);
    if (!s) return Promise.resolve();
    return rpc('logout_account', { p_token: s.token }).catch(function () {});
  }

  function games() {
    return rpc('get_games', {}).then(function (rows) { return rows || []; });
  }

  function addGame(game) {
    var s = session();
    return rpc('add_game', { p_token: s && s.token, p_data: game });
  }

  function comments(gameId) {
    return rpc('get_comments', { p_game_id: gameId }).then(function (rows) { return rows || []; });
  }

  function addComment(gameId, text, parentId) {
    var s = session();
    if (!s) throw new Error('Вы не вошли');
    return rpc('add_comment', {
      p_token: s.token,
      p_game_id: gameId,
      p_text: text,
      p_parent_id: parentId || null
    });
  }

  function deleteGame(id) {
    var s = session();
    if (!s) throw new Error('Вы не вошли');
    return rpc('delete_game', { p_token: s.token, p_id: id });
  }

  function deleteComment(id) {
    var s = session();
    if (!s) throw new Error('Вы не вошли');
    return rpc('delete_comment', { p_token: s.token, p_id: id });
  }

  function profiles() {
    var s = session();
    return rpc('get_accounts', { p_token: s && s.token }).then(function (rows) { return rows || []; });
  }

  function updateProfile(id, patch) {
    var s = session();
    return rpc('admin_update_account', {
      p_token: s && s.token,
      p_id: id,
      p_nickname: patch.login || patch.nickname,
      p_role: patch.role,
      p_title: patch.title || '',
      p_title_color: patch.title_color || '#d33',
      p_can_add: !!patch.can_add_games,
      p_can_mod: !!patch.can_delete_comments
    });
  }

  function setNickname(nickname) {
    var s = session();
    if (!s) throw new Error('Вы не вошли');
    return rpc('set_my_nickname_token', { p_token: s.token, p_new: nickname });
  }

  global.DB = {
    enabled: enabled,
    session: session,
    current: current,
    refresh: refresh,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    games: games,
    addGame: addGame,
    comments: comments,
    addComment: addComment,
    deleteComment: deleteComment,
    deleteGame: deleteGame,
    profiles: profiles,
    updateProfile: updateProfile,
    setNickname: setNickname
  };
})(window);
