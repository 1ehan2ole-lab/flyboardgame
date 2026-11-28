/* Supabase REST client. Works only when config.js has URL and publishable key. */
(function (global) {
  'use strict';

  var cfg = global.SUPABASE || {};
  var base = String(cfg.url || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
  var key = cfg.key || '';
  var enabled = !!(base && key);
  var TOKEN_KEY = 'flyboardgame_sb_session_v1';

  function emailFor(value) {
    return String(value || '').trim();
  }

  function makeHeaders(token) {
    var h = {
      'apikey': key,
      'Authorization': 'Bearer ' + (token || key),
      'Content-Type': 'application/json'
    };
    return h;
  }

  function request(path, options) {
    var opts = options || {};
    opts.headers = Object.assign(makeHeaders(opts.token), opts.headers || {});
    delete opts.token;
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

  function session() {
    try {
      var raw = global.localStorage.getItem(TOKEN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function setSession(value) {
    try {
      if (value) global.localStorage.setItem(TOKEN_KEY, JSON.stringify(value));
      else global.localStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }

  function current() { return session(); }

  function fetchProfile(token, userId) {
    if (!userId) return Promise.resolve(null);
    return request('/rest/v1/profiles?id=eq.' + encodeURIComponent(userId) + '&select=login,role,title,can_add_games,can_delete_comments', { token: token })
      .then(function (rows) { return rows && rows.length ? rows[0] : null; })
      .catch(function () { return null; });
  }

  function refresh() {
    var s = session();
    if (!s) return Promise.resolve(null);
    return fetchProfile(s.access_token, s.user_id).then(function (profile) {
      if (profile) {
        s.login = profile.login || s.login;
        s.role = profile.role || s.role;
        s.title = profile.title || '';
        s.can_add_games = !!profile.can_add_games;
        s.can_delete_comments = !!profile.can_delete_comments;
        setSession(s);
      }
      return s;
    }).catch(function () { return s; });
  }

  function signUp(login, password) {
    var email = emailFor(login);
    return request('/auth/v1/signup', {
      method: 'POST',
      body: JSON.stringify({ email: email, password: password, data: { login: email.split('@')[0] } })
    }).then(function (body) {
      var token = body.access_token || (body.session && body.session.access_token);
      var user = body.user || (body.session && body.session.user);
      if (!token) return { ok: true, pending: true };
      return fetchProfile(token, user && user.id).then(function (profile) {
        setSession({
          access_token: token,
          user_id: user && user.id,
          email: email,
          login: (profile && profile.login) || login,
          role: (profile && profile.role) || 'user',
          title: (profile && profile.title) || '',
          can_add_games: !!(profile && profile.can_add_games),
          can_delete_comments: !!(profile && profile.can_delete_comments)
        });
        return { ok: true, pending: false };
      });
    });
  }

  function signIn(login, password) {
    var email = emailFor(login);
    return request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email: email, password: password })
    }).then(function (body) {
      var token = body.access_token;
      var user = body.user;
      if (!token) throw new Error('Не удалось войти');
      return fetchProfile(token, user && user.id).then(function (profile) {
        setSession({
          access_token: token,
          user_id: user && user.id,
          email: email,
          login: (profile && profile.login) || login,
          role: (profile && profile.role) || 'user',
          title: (profile && profile.title) || '',
          can_add_games: !!(profile && profile.can_add_games),
          can_delete_comments: !!(profile && profile.can_delete_comments)
        });
        return { ok: true };
      });
    });
  }

  function signOut() {
    setSession(null);
  }

  function profiles() {
    return request('/rest/v1/profiles?select=id,login,role,title,can_add_games,can_delete_comments,created_at&order=created_at.asc', {});
  }

  function setNickname(nickname) {
    var s = session();
    if (!s) throw new Error('Вы не вошли');
    return request('/rest/v1/rpc/set_my_nickname', {
      method: 'POST',
      token: s.access_token,
      body: JSON.stringify({ new_nickname: nickname })
    });
  }

  function updateProfile(id, patch) {
    var s = session();
    return request('/rest/v1/profiles?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Prefer': 'return=representation' },
      token: s && s.access_token,
      body: JSON.stringify(patch)
    });
  }

  function games() {
    return request('/rest/v1/games?select=data&order=created_at.desc', {}).then(function (rows) {
      return (rows || []).map(function (row) { return row.data; });
    });
  }

  function addGame(game) {
    var s = session();
    return request('/rest/v1/games', {
      method: 'POST',
      headers: { 'Prefer': 'return=representation' },
      token: s && s.access_token,
      body: JSON.stringify({
        id: game.id,
        title: game.title,
        data: game,
        created_by: s ? s.user_id : null
      })
    });
  }

  function comments(gameId) {
    return request('/rest/v1/comments?game_id=eq.' + encodeURIComponent(gameId) + '&select=*&order=created_at.asc', {})
      .then(function (rows) { return rows || []; });
  }

  function addComment(gameId, text) {
    var s = session();
    if (!s) throw new Error('Вы не вошли');
    return request('/rest/v1/comments', {
      method: 'POST',
      headers: { 'Prefer': 'return=representation' },
      token: s.access_token,
      body: JSON.stringify({
        game_id: gameId,
        user_id: s.user_id,
        user_login: s.login,
        text: text
      })
    });
  }

  function deleteComment(id) {
    var s = session();
    if (!s) throw new Error('Вы не вошли');
    return request('/rest/v1/comments?id=eq.' + encodeURIComponent(id), {
      method: 'DELETE',
      token: s.access_token
    });
  }

  global.DB = {
    enabled: enabled,
    session: session,
    current: current,
    refresh: refresh,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    profiles: profiles,
    updateProfile: updateProfile,
    setNickname: setNickname,
    games: games,
    addGame: addGame,
    comments: comments,
    addComment: addComment,
    deleteComment: deleteComment
  };
})(window);
