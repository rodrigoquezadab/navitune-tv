// Navitune TV: a Navidrome client for the TV. Talks to Navidrome through the Subsonic API
// (/rest, proxied by nginx so the page and the API share one origin). Built for the
// Android TV remote (arrows, OK and Back), and it also works with a mouse or touch screen.
(function () {
  'use strict';

  var CLIENT = 'navitune-tv';
  var T = window.T;
  var $ = function (s) { return document.querySelector(s); };
  var view = $('#view');
  var audio = $('#audio');
  var dialog = $('#dialog');
  // Bridge exposed by the Android app (absent in a normal browser).
  var tvApp = window.NavituneTV || null;

  window.applyI18n();

  // ---------- Session ----------
  var session = JSON.parse(localStorage.getItem('session') || 'null');

  function params(extra) {
    var p = new URLSearchParams({ u: session.u, t: session.t, s: session.s, v: '1.16.1', c: CLIENT, f: 'json' });
    Object.keys(extra || {}).forEach(function (k) {
      if (Array.isArray(extra[k])) { p.delete(k); extra[k].forEach(function (v) { p.append(k, v); }); }
      else p.set(k, extra[k]);
    });
    return p.toString();
  }
  function url(method, extra) { return '/rest/' + method + '?' + params(extra); }

  // post: parameters go in the body (long song lists don't fit in a URL).
  function api(method, extra, cred, post) {
    var saved = session;
    if (cred) session = cred;
    var body = params(extra);
    session = saved;
    var req = post
      ? fetch('/rest/' + method, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body })
      : fetch('/rest/' + method + '?' + body);
    return req.then(function (r) { return r.json(); }).then(function (j) {
      var r = j['subsonic-response'];
      if (!r || r.status !== 'ok') {
        var e = new Error((r && r.error && r.error.message) || T.serverError);
        e.code = r && r.error && r.error.code;
        throw e;
      }
      return r;
    });
  }

  function cover(id, size) {
    return id ? url('getCoverArt', { id: id, size: size || 300 }) : '';
  }

  // ---------- Helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function dur(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  function img(src, alt) {
    return src ? '<img loading="lazy" src="' + esc(src) + '" alt="' + esc(alt || '') + '" onerror="this.classList.add(\'broken\')">'
      : '<span class="img-empty" aria-hidden="true">♪</span>';
  }
  function loading() { view.innerHTML = '<p class="notice">' + esc(T.loading) + '</p>'; }
  function error(e) {
    if (e && (e.code === 40 || e.code === 41 || e.code === 44)) { signOut(); return; }
    view.innerHTML = '<p class="notice">' + esc(T.loadFailed) + esc(e && e.message) +
      '</p><p><button type="button" data-k="retry" onclick="location.reload()">' + esc(T.retry) + '</button></p>';
    focusInitial();
  }

  // ---------- Remote-control navigation ----------
  var SEL = 'a[href], button:not([disabled]), input, [tabindex="0"]';

  function focusables() {
    var root = dialog.hidden ? document : dialog;   // while the dialog is open, focus stays inside it
    return Array.prototype.filter.call(root.querySelectorAll(SEL), function (e) {
      if (e.closest('[hidden]')) return false;
      var r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }

  function focus(e) {
    if (!e) return;
    e.focus({ preventScroll: true });
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function move(dir) {
    var cur = document.activeElement;
    var list = focusables();
    if (!cur || cur === document.body || cur === view || list.indexOf(cur) < 0) {
      focusInitial();
      return true;
    }
    // Look inside the same zone first (screen, player or header): that way Down walks every row
    // even when the fixed player covers the next one, and only reaches the player at the end.
    var zone = cur.closest('#dialog, #view, #player, #header, #side');
    if (zone) {
      var same = list.filter(function (e) { return zone.contains(e); });
      if (pick(cur, same, dir)) return true;
    }
    if (pick(cur, list, dir)) return true;
    if (dir === 'up') window.scrollTo({ top: 0 });
    return false;
  }

  function pick(cur, list, dir) {
    var r = cur.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var best = null, score = Infinity;
    list.forEach(function (e) {
      if (e === cur) return;
      var q = e.getBoundingClientRect();
      var qx = q.left + q.width / 2, qy = q.top + q.height / 2;
      var main, side;
      if (dir === 'right') {
        if (qx <= cx) return;
        main = Math.max(0, q.left - r.right);
        side = Math.max(0, q.top - r.bottom, r.top - q.bottom);
      } else if (dir === 'left') {
        if (qx >= cx) return;
        main = Math.max(0, r.left - q.right);
        side = Math.max(0, q.top - r.bottom, r.top - q.bottom);
      } else if (dir === 'down') {
        if (qy <= cy || q.top < r.top + r.height / 2) return;   // (the focused card grows: don't mistake its neighbour for "below")
        main = Math.max(0, q.top - r.bottom);
        side = Math.max(0, q.left - r.right, r.left - q.right);
      } else {
        if (qy >= cy || q.bottom > r.bottom - r.height / 2) return;
        main = Math.max(0, r.top - q.bottom);
        side = Math.max(0, q.left - r.right, r.left - q.right);
      }
      var center = (dir === 'right' || dir === 'left') ? Math.abs(qy - cy) : Math.abs(qx - cx);
      var p = main + side * 4 + center * 0.05;
      if (p < score) { score = p; best = e; }
    });
    if (best) { focus(best); return true; }
    return false;
  }

  function focusInitial() {
    if (!dialog.hidden) { focus(dialog.querySelector('[data-start]') || dialog.querySelector(SEL)); return; }
    var e = view.querySelector('[data-start]') || view.querySelector(SEL) || document.querySelector('#menu a');
    focus(e);
  }

  // Back (Escape, Backspace or the remote's Back key; the Android app calls window.goBack()).
  // Returns false when there is nothing to undo, so the app can go to the background.
  var lastBack = 0;
  function goBack() {
    // On the TV one press of Back can arrive twice (the Android app and the page's own keydown,
    // e.g. right after the keyboard closes): the second one would close the dialog being typed in.
    var now = Date.now();
    if (now - lastBack < 400) return true;
    lastBack = now;
    var cur = document.activeElement;
    var inText = cur && cur.tagName === 'INPUT' && cur.type !== 'checkbox';
    // A text field first (also inside a dialog): Back leaves it for the next button (e.g. "Save")
    // instead of closing the dialog and losing what was typed.
    if (inText) { leaveField(cur); return true; }
    if (!dialog.hidden) { closeDialog(); return true; }
    if (cur && cur.classList.contains('seeking')) { cur.classList.remove('seeking'); return true; }
    if (location.hash && location.hash !== '#/artists' && location.hash !== '#/') {
      // Previous screen; if there is none (the app was just opened or reloaded here), go one level up
      // replacing this screen, so Back never bounces between two screens.
      if (trail.length > 1) history.back();
      else { replacing = true; location.replace(parentOf(location.hash)); }
      return true;
    }
    return false;
  }
  window.goBack = goBack;

  // Screens visited in this page, to know whether there is a previous one to go back to.
  var trail = [location.hash];
  var replacing = false;
  function trackTrail() {
    var h = location.hash;
    if (replacing) { trail[trail.length - 1] = h; replacing = false; }
    else if (trail.length > 1 && trail[trail.length - 2] === h) trail.pop();
    else trail.push(h);
  }

  // One level up: album -> its artist, artist -> Artists, playlist -> Playlists, genre -> Genres.
  var albumArtist = {};
  function parentOf(hash) {
    var parts = hash.replace(/^#\/?/, '').split('/');
    if (parts[0] === 'album' && albumArtist[parts[1]]) return '#/artist/' + encodeURIComponent(albumArtist[parts[1]]);
    if (parts[0] === 'playlist') return '#/playlists';
    if (parts[0] === 'genre') return '#/genres';
    return '#/artists';
  }

  // Leaves a text field (closing the on-screen keyboard) and moves focus to the next control,
  // never back to a text field: re-focusing it would open the keyboard again in a loop.
  function leaveField(field) {
    var list = focusables().filter(function (e) { return e.tagName !== 'INPUT'; });
    var next = list.filter(function (e) { return field.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING; })[0];
    field.blur();
    focus(next || list[0] || null);
  }

  var KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    Up: 'up', Down: 'down', Left: 'left', Right: 'right'
  };

  document.addEventListener('keydown', function (ev) {
    var cur = document.activeElement;
    var inText = cur && cur.tagName === 'INPUT' && cur.type !== 'checkbox';

    // Media keys on the remote or keyboard.
    switch (ev.key) {
      case 'MediaPlayPause': case 'MediaPlay': case 'MediaPause': toggle(); ev.preventDefault(); return;
      case 'MediaTrackNext': case 'MediaFastForward': next(); ev.preventDefault(); return;
      case 'MediaTrackPrevious': case 'MediaRewind': prev(); ev.preventDefault(); return;
      case 'MediaStop': audio.pause(); ev.preventDefault(); return;
    }

    // Back: Escape on a PC, Backspace outside a text field, or the remote's Back key.
    if (ev.key === 'Escape' || ev.key === 'GoBack' || ev.key === 'BrowserBack' || (ev.key === 'Backspace' && !inText)) {
      if (goBack()) ev.preventDefault();
      return;
    }

    if (cur && cur.id === 'pl-seek' && ev.key === 'Enter') {
      cur.classList.toggle('seeking');
      ev.preventDefault();
      return;
    }

    var dir = KEYS[ev.key];
    if (!dir) return;

    // Unsynced lyrics: Up/Down scroll the text; at either end they move on as usual.
    if (cur && cur.id === 'lyrics' && (dir === 'up' || dir === 'down')) {
      var room = dir === 'down' ? cur.scrollHeight - cur.clientHeight - cur.scrollTop : cur.scrollTop;
      if (room > 2) {
        cur.scrollBy({ top: (dir === 'down' ? 1 : -1) * cur.clientHeight * 0.6, behavior: 'smooth' });
        ev.preventDefault();
        return;
      }
    }

    // Seek bar: OK enters "seek" mode, where left/right skip ±10 s;
    // outside that mode the arrows move between controls like everywhere else.
    if (cur && cur.id === 'pl-seek' && cur.classList.contains('seeking')) {
      if (dir === 'left' || dir === 'right') {
        if (audio.duration) audio.currentTime = Math.max(0, Math.min(audio.duration - 1, audio.currentTime + (dir === 'right' ? 10 : -10)));
        ev.preventDefault();
        return;
      }
      cur.classList.remove('seeking');
    }
    // In a text field, left/right move the caret except at either end.
    if (inText && (dir === 'left' || dir === 'right')) {
      var at = cur.selectionStart, end = cur.value.length;
      if (dir === 'left' && at > 0) return;
      if (dir === 'right' && at < end) return;
    }
    if (move(dir)) ev.preventDefault();
    else if (dir === 'up' || dir === 'down') ev.preventDefault();
  });

  // Remembers the focused element on each screen so Back returns to it.
  var memory = {};
  function restore() {
    var m = memory[location.hash];
    if (m && m.k) {
      var e = view.querySelector('[data-k="' + CSS.escape(m.k) + '"]');
      if (e) {
        window.scrollTo(0, m.y);
        e.focus({ preventScroll: true });
        e.scrollIntoView({ block: 'nearest' });
        return;
      }
    }
    window.scrollTo(0, 0);
    focusInitial();
  }
  function remember() {
    var cur = document.activeElement;
    memory[location.hash] = { k: cur && cur.dataset ? cur.dataset.k : null, y: window.scrollY };
  }

  // ---------- Screens ----------
  var artistsCache = null;

  // Artists carousel rows: 1, 2, 3 or 5, chosen on the Artists screen and remembered.
  var ROW_CHOICES = [1, 2, 3, 5];
  var rows = +localStorage.getItem('artistRows') || 3;

  // Sizes the cards so the chosen number of rows fills the visible height.
  function fitCarousel() {
    var c = view.querySelector('.carousel');
    if (!c) return;
    // With several rows: smaller title, letters on one tight line and one-line names.
    view.querySelectorAll('.view-title, .letters').forEach(function (e) { e.classList.toggle('tight', rows > 1); });
    c.classList.toggle('compact', rows > 1);
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    var gap = (rows > 1 ? 0.5 : 1.2) * rem;
    c.style.setProperty('--rows', rows);
    c.style.setProperty('--gap', gap + 'px');
    var player = $('#player');
    var bottom = player.hidden ? 0 : player.getBoundingClientRect().height;
    var cs = getComputedStyle(c);
    var pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    var avail = window.innerHeight - (c.getBoundingClientRect().top + window.scrollY) - bottom - pad - 0.4 * rem;
    // Measure what a card adds below its image (text and padding) at a trial size, then fit.
    c.style.setProperty('--card', 8 * rem + 'px');
    var card = c.querySelector('.card');
    var extra = card ? card.getBoundingClientRect().height / (card.getBoundingClientRect().width / card.offsetWidth || 1) - 8 * rem + 0.3 * rem : 2 * rem;
    var size = Math.floor((avail - gap * (rows - 1)) / rows - extra);
    size = Math.max(rem, Math.min(13 * rem, size));
    c.style.setProperty('--card', size + 'px');
  }
  window.addEventListener('resize', fitCarousel);

  // Every artist in one horizontal carousel (left/right) of 1 to 5 rows; the letters jump inside it.
  function artistsScreen() {
    var draw = function (indexes) {
      var letters = indexes.map(function (g) {
        return '<a href="#/artists" class="letter" data-k="letter-' + esc(g.name) + '" data-letter="' + esc(g.name) + '">' + esc(g.name) + '</a>';
      }).join('');
      var total = 0;
      var cards = indexes.map(function (g) {
        total += g.artist.length;
        return g.artist.map(function (a, i) {
          return '<a class="card" href="#/artist/' + encodeURIComponent(a.id) + '" data-k="ar-' + esc(a.id) + '"' +
            (i === 0 ? ' data-letter="' + esc(g.name) + '"' : '') + '>' +
            img(cover(a.coverArt || a.id, 300), '') +
            '<span class="name">' + esc(a.name) + '</span></a>';
        }).join('');
      }).join('');
      view.innerHTML = '<div class="view-title"><h1>' + esc(T.artists) + '</h1><span class="detail">' + total + '</span>' +
        '<span class="current"></span>' +
        '<div class="rows" role="group" aria-label="' + esc(T.rows) + '"><span class="detail">' + esc(T.rows) + '</span>' +
        ROW_CHOICES.map(function (n) {
          return '<button type="button" data-rows="' + n + '" data-k="rows-' + n + '"' + (n === rows ? ' class="active" aria-pressed="true"' : ' aria-pressed="false"') + '>' + n + '</button>';
        }).join('') + '</div></div>' +
        '<nav class="letters" aria-label="' + esc(T.jumpToLetter) + '">' + letters + '</nav>' +
        '<div class="carousel">' + cards + '</div>';
      view.querySelectorAll('[data-rows]').forEach(function (b) {
        b.addEventListener('click', function () {
          rows = +b.dataset.rows;
          localStorage.setItem('artistRows', rows);
          view.querySelectorAll('[data-rows]').forEach(function (x) {
            var on = x === b;
            x.classList.toggle('active', on);
            x.setAttribute('aria-pressed', on);
          });
          fitCarousel();
        });
      });
      fitCarousel();
      // The focused artist's full name next to the title (on the cards it can be cut off).
      var current = view.querySelector('.current');
      view.querySelector('.carousel').addEventListener('focusin', function (ev) {
        var card = ev.target.closest('.card');
        if (card) current.textContent = card.querySelector('.name').textContent;
      });
      view.querySelectorAll('.letter').forEach(function (l) {
        l.addEventListener('click', function (ev) {
          ev.preventDefault();
          focus(view.querySelector('.carousel [data-letter="' + CSS.escape(l.dataset.letter) + '"]'));
        });
      });
      var first = view.querySelector('.card');
      if (first) first.setAttribute('data-start', '');
      restore();
    };
    if (artistsCache) { draw(artistsCache); return; }
    loading();
    api('getArtists').then(function (r) {
      artistsCache = (r.artists && r.artists.index) || [];
      draw(artistsCache);
    }).catch(error);
  }

  function artistScreen(id) {
    loading();
    api('getArtist', { id: id }).then(function (r) {
      var a = r.artist;
      var albums = (a.album || []).slice().sort(function (x, y) { return (x.year || 0) - (y.year || 0) || String(x.name).localeCompare(y.name); });
      view.innerHTML =
        '<div class="hero">' + img(cover(a.coverArt || a.id, 400), '') +
        '<div><p class="detail">' + esc(T.artist) + '</p><h1>' + esc(a.name) + '</h1>' +
        '<p class="detail">' + esc(T.albums(albums.length)) + '</p>' +
        '<div class="actions">' +
        '<button type="button" data-k="all" data-start id="b-all">' + esc(T.playAll) + '</button>' +
        '<button type="button" data-k="shuffle" id="b-shuffle">' + esc(T.shuffle) + '</button></div></div></div>' +
        '<div class="grid">' + albums.map(albumCard).join('') + '</div>';
      $('#b-all').addEventListener('click', function () { playAlbums(albums, false); });
      $('#b-shuffle').addEventListener('click', function () { playAlbums(albums, true); });
      restore();
    }).catch(error);
  }

  // Plays every song of the given albums, in order or shuffled.
  function playAlbums(albums, shuffled) {
    return Promise.all(albums.map(function (d) { return api('getAlbum', { id: d.id }); })).then(function (rs) {
      var songs = [];
      rs.forEach(function (x) { songs = songs.concat(x.album.song || []); });
      if (shuffled) shuffle(songs);
      play(songs, 0);
    }).catch(error);
  }

  // Song row: the main button plays it and "＋" adds it to a playlist or to the queue.
  function trackRow(c, i, num, text, k) {
    return '<li><button type="button" class="track" data-i="' + i + '" data-k="' + esc(k || 'c-' + c.id) + '">' +
      '<span class="num">' + num + '</span><span class="t">' + text + '</span>' +
      '<span class="dur">' + dur(c.duration) + '</span></button>' +
      '<button type="button" class="add" data-i="' + i + '" data-k="m-' + esc(k || c.id) + '" aria-label="' + esc(T.addToPlaylist) + '">＋</button></li>';
  }
  function bindTracks(container, list, onPick) {
    container.querySelectorAll('.track').forEach(function (b) {
      b.addEventListener('click', function () { onPick(+b.dataset.i); });
    });
    container.querySelectorAll('.add').forEach(function (b) {
      b.addEventListener('click', function () { var c = list[+b.dataset.i]; addTo([c], T.quote(c.title), true); });
    });
  }

  function albumCard(d) {
    return '<a class="card" href="#/album/' + encodeURIComponent(d.id) + '" data-k="al-' + esc(d.id) + '">' +
      img(cover(d.coverArt || d.id, 300), '') +
      '<span class="name">' + esc(d.name) + '</span>' +
      '<span class="detail">' + esc(d.year || '') + '</span></a>';
  }

  function albumScreen(id) {
    loading();
    api('getAlbum', { id: id }).then(function (r) {
      var d = r.album;
      albumArtist[encodeURIComponent(id)] = d.artistId;
      var songs = d.song || [];
      var multiDisc = songs.some(function (c) { return (c.discNumber || 1) > 1; });
      var total = songs.reduce(function (s, c) { return s + (c.duration || 0); }, 0);
      view.innerHTML =
        '<div class="hero">' + img(cover(d.coverArt || d.id, 500), '') +
        '<div><p class="detail">' + esc(T.album) + '</p><h1>' + esc(d.name) + '</h1>' +
        '<p><a class="link" href="#/artist/' + encodeURIComponent(d.artistId) + '" data-k="artist">' + esc(d.artist) + '</a></p>' +
        '<p class="detail">' + esc([d.year, T.songs(songs.length), dur(total)].filter(Boolean).join(' · ')) + '</p>' +
        '<div class="actions">' +
        '<button type="button" data-k="play" data-start id="b-play">' + esc(T.play) + '</button>' +
        '<button type="button" data-k="shuffle" id="b-shuffle">' + esc(T.shuffle) + '</button>' +
        '<button type="button" data-k="to-playlist" id="b-pl">' + esc(T.addPlaylistBtn) + '</button></div></div></div>' +
        '<ol class="tracks">' + songs.map(function (c, i) {
          return trackRow(c, i, (multiDisc ? (c.discNumber || 1) + '-' : '') + (c.track || i + 1),
            esc(c.title) + (c.artist && c.artist !== d.artist ? '<span class="detail"> · ' + esc(c.artist) + '</span>' : ''));
        }).join('') + '</ol>';
      $('#b-play').addEventListener('click', function () { play(songs, 0); });
      $('#b-shuffle').addEventListener('click', function () { play(shuffle(songs.slice()), 0); });
      $('#b-pl').addEventListener('click', function () { addTo(songs, T.theAlbum(d.name), true); });
      bindTracks(view, songs, function (i) { play(songs, i); });
      markCurrent();
      restore();
    }).catch(error);
  }

  // ---------- Genres ----------
  // All genres, the ones with most albums first.
  function genresScreen() {
    loading();
    api('getGenres').then(function (r) {
      var gs = ((r.genres && r.genres.genre) || []).filter(function (g) { return g.albumCount > 0; });
      gs.sort(function (a, b) { return b.albumCount - a.albumCount || String(a.value).localeCompare(b.value); });
      view.innerHTML = '<div class="view-title"><h1>' + esc(T.genres) + '</h1><span class="detail">' + gs.length + '</span></div>' +
        (gs.length ? '<div class="chips">' + gs.map(function (g, i) {
          return '<a class="chip" href="#/genre/' + encodeURIComponent(g.value) + '" data-k="g-' + esc(g.value) + '"' + (i === 0 ? ' data-start' : '') + '>' +
            esc(g.value) + '<span class="detail"> ' + g.albumCount + '</span></a>';
        }).join('') + '</div>'
          : '<p class="notice">' + esc(T.noGenres) + '</p>');
      restore();
    }).catch(error);
  }

  // Albums of a genre (fetched in pages of 500) and random songs of it.
  function genreScreen(name) {
    loading();
    var albums = [];
    var page = function (offset) {
      return api('getAlbumList2', { type: 'byGenre', genre: name, size: 500, offset: offset }).then(function (r) {
        var list = (r.albumList2 && r.albumList2.album) || [];
        albums = albums.concat(list);
        return list.length === 500 ? page(offset + 500) : albums;
      });
    };
    page(0).then(function () {
      albums.sort(function (x, y) { return String(x.artist).localeCompare(y.artist) || (x.year || 0) - (y.year || 0); });
      view.innerHTML = '<div class="view-title"><h1>' + esc(name) + '</h1><span class="detail">' + esc(T.genre) + ' · ' + esc(T.albums(albums.length)) + '</span></div>' +
        '<div class="actions"><button type="button" data-k="shuffle" data-start id="b-shuffle">' + esc(T.shuffle) + '</button></div>' +
        '<div class="grid">' + albums.map(function (d) {
          return '<a class="card" href="#/album/' + encodeURIComponent(d.id) + '" data-k="al-' + esc(d.id) + '">' +
            img(cover(d.coverArt || d.id, 300), '') + '<span class="name">' + esc(d.name) + '</span>' +
            '<span class="detail">' + esc(d.artist) + '</span></a>';
        }).join('') + '</div>';
      $('#b-shuffle').addEventListener('click', function () {
        api('getSongsByGenre', { genre: name, count: 500 }).then(function (r) {
          var songs = (r.songsByGenre && r.songsByGenre.song) || [];
          if (songs.length) play(shuffle(songs), 0);
        }).catch(error);
      });
      restore();
    }).catch(error);
  }

  // ---------- Similar names (voice recognition and typos: "agua" finds "Aqua") ----------
  function allArtists() {
    if (artistsCache) return Promise.resolve(artistsCache);
    return api('getArtists').then(function (r) {
      artistsCache = (r.artists && r.artists.index) || [];
      return artistsCache;
    });
  }
  var ACCENTS = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g');   // combining accents left by NFD
  function plain(s) {
    return String(s || '').normalize('NFD').replace(ACCENTS, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function distance(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  // Artists whose name (or one of its words) is one or two letters away from the query.
  function similarArtists(query, indexes) {
    var qn = plain(query);
    if (qn.length < 3) return [];
    var limit = qn.length <= 5 ? 1 : 2;
    var out = [];
    indexes.forEach(function (g) {
      g.artist.forEach(function (a) {
        var n = plain(a.name);
        var parts = [n, n.replace(/ /g, '')].concat(n.split(' '));
        var best = Infinity;
        parts.forEach(function (p) {
          if (p && Math.abs(p.length - qn.length) <= limit) best = Math.min(best, distance(qn, p));
        });
        if (best <= limit) out.push({ a: a, d: best });
      });
    });
    out.sort(function (x, y) { return x.d - y.d || String(x.a.name).localeCompare(y.a.name); });
    return out.slice(0, 8).map(function (x) { return x.a; });
  }

  var lastQuery = '';
  // Voice search through the Android TV app's speech recognizer.
  var canVoice = !!(tvApp && tvApp.canVoiceSearch && tvApp.canVoiceSearch());
  // The recognizer takes the audio focus and pauses the music: it resumes when it's done.
  var playBeforeVoice = false;
  window.beforeVoice = function () { playBeforeVoice = !audio.paused; };
  window.onVoiceListening = function () { toast(T.listening); };
  window.onVoicePartial = function (text) { var q = $('#q'); if (q) q.value = text; };
  window.onVoiceResult = function (text) {
    if (playBeforeVoice && audio.paused) audio.play().catch(function () {});
    playBeforeVoice = false;
    if (!text) { toast(T.notHeard); return; }
    $('#toast').hidden = true;
    lastQuery = text;
    if (location.hash !== '#/search') { location.hash = '#/search'; return; }
    $('#q').value = text;
    $('#f-search').requestSubmit();
  };
  function searchScreen() {
    view.innerHTML = '<div class="view-title"><h1>' + esc(T.search) + '</h1></div>' +
      '<form id="f-search" class="search" role="search">' +
      '<input id="q" type="search" data-k="q" data-start placeholder="' + esc(T.searchPlaceholder) + '" autocomplete="off" value="' + esc(lastQuery) + '">' +
      (canVoice ? '<button type="button" id="b-voice" data-k="voice" aria-label="' + esc(T.voiceSearch) + '" title="' + esc(T.voiceSearch) + '">🎤</button>' : '') +
      '<button type="submit" data-k="go">' + esc(T.search) + '</button></form><div id="results"></div>';
    var q = $('#q');
    var timer;
    var run = function () {
      var text = q.value.trim();
      lastQuery = q.value;
      var res = $('#results');
      if (!text) { res.innerHTML = ''; return; }
      Promise.all([api('search3', { query: text, artistCount: 24, albumCount: 24, songCount: 40 }), allArtists()]).then(function (rs) {
        if (q.value.trim() !== text) return;
        var s = rs[0].searchResult3 || {};
        var ar = s.artist || [], al = s.album || [], so = s.song || [];
        var found = {};
        ar.forEach(function (a) { found[a.id] = 1; });
        var near = similarArtists(text, rs[1]).filter(function (a) { return !found[a.id]; });
        var artistGrid = function (list) {
          return '<div class="grid">' + list.map(function (a) {
            return '<a class="card round" href="#/artist/' + encodeURIComponent(a.id) + '" data-k="ar-' + esc(a.id) + '">' +
              img(cover(a.coverArt || a.id, 300), '') + '<span class="name">' + esc(a.name) + '</span></a>';
          }).join('') + '</div>';
        };
        var html = '';
        if (ar.length) html += '<h2>' + esc(T.artists) + '</h2>' + artistGrid(ar);
        if (near.length) html += '<h2>' + esc(T.similarArtists) + '</h2>' + artistGrid(near);
        if (al.length) html += '<h2>' + esc(T.searchAlbums) + '</h2><div class="grid">' + al.map(function (d) {
          return '<a class="card" href="#/album/' + encodeURIComponent(d.id) + '" data-k="al-' + esc(d.id) + '">' +
            img(cover(d.coverArt || d.id, 300), '') + '<span class="name">' + esc(d.name) + '</span>' +
            '<span class="detail">' + esc(d.artist) + '</span></a>';
        }).join('') + '</div>';
        if (so.length) html += '<h2>' + esc(T.searchSongs) + '</h2><ol class="tracks">' + so.map(function (c, i) {
          return trackRow(c, i, i + 1, esc(c.title) + '<span class="detail"> · ' + esc(c.artist) + ' — ' + esc(c.album) + '</span>');
        }).join('') + '</ol>';
        res.innerHTML = html || '<p class="notice">' + esc(T.noResults) + '</p>';
        bindTracks(res, so, function (i) { play(so, i); });
        markCurrent();
      }).catch(error);
    };
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 400); });
    if (canVoice) $('#b-voice').addEventListener('click', function () { tvApp.voiceSearch(); });
    $('#f-search').addEventListener('submit', function (ev) {
      ev.preventDefault();
      clearTimeout(timer);
      run();
      q.blur();
      setTimeout(function () { focus($('#results').querySelector(SEL) || q); }, 600);
    });
    if (lastQuery) run();
    var m = memory[location.hash];
    if (m && m.k && m.k !== 'q') {
      setTimeout(function () {
        var e = view.querySelector('[data-k="' + CSS.escape(m.k) + '"]');
        if (e) { window.scrollTo(0, m.y); e.focus({ preventScroll: true }); }
      }, 700);
    } else {
      focus(q);
    }
  }

  function nowPlayingScreen() {
    var c = queue[pos];
    if (!c) {
      view.innerHTML = '<div class="view-title"><h1>' + esc(T.nowPlaying) + '</h1></div><p class="notice">' + esc(T.nothingPlaying) + '</p>' +
        '<p><a href="#/artists" class="button" data-start data-k="go">' + esc(T.goToArtists) + '</a></p>';
      restore();
      return;
    }
    view.innerHTML =
      '<div class="hero big">' + img(cover(c.coverArt || c.albumId, 600), '') +
      '<div><p class="detail">' + esc(T.nowPlaying) + '</p><h1 id="np-title">' + esc(c.title) + '</h1>' +
      '<p><a class="link" href="#/artist/' + encodeURIComponent(c.artistId) + '" data-k="artist">' + esc(c.artist) + '</a></p>' +
      '<p><a class="link" href="#/album/' + encodeURIComponent(c.albumId) + '" data-k="album">' + esc(c.album) + '</a></p></div></div>' +
      '<h2>' + esc(T.queueTitle(queue.length)) + '</h2>' +
      '<div class="actions"><button type="button" data-k="save-queue" id="b-save">' + esc(T.saveAsPlaylist) + '</button>' +
      '<button type="button" data-k="lyrics" id="b-lyrics">' + esc(T.lyricsBtn) + '</button></div>' +
      '<ol class="tracks">' + queue.map(function (s, i) {
        return '<li><button type="button" class="track" data-i="' + i + '" data-k="q-' + i + '"' + (i === pos ? ' data-start' : '') + '>' +
          '<span class="num">' + (i + 1) + '</span><span class="t">' + esc(s.title) +
          '<span class="detail"> · ' + esc(s.artist) + '</span></span>' +
          '<span class="dur">' + dur(s.duration) + '</span></button></li>';
      }).join('') + '</ol>';
    view.querySelectorAll('.track').forEach(function (b) {
      b.addEventListener('click', function () { playAt(+b.dataset.i); });
    });
    $('#b-save').addEventListener('click', function () { addTo(queue.slice(), T.theQueue(queue.length), false); });
    $('#b-lyrics').addEventListener('click', function () { location.hash = '#/lyrics'; });
    markCurrent();
    restore();
  }

  // ---------- Lyrics and karaoke ----------
  // Lyrics come from Navidrome first (embedded tags or .lrc files, OpenSubsonic getLyricsBySongId);
  // when it has none, or only unsynced ones, from LRCLIB (lrclib.net, free, no key), which often
  // has synced lyrics and sometimes word-by-word timing, used by karaoke mode.
  // Result: { synced: bool, lines: [{ t: seconds, end: seconds|null, text, words: [{ t, text }]|null }] }
  var lyricsCache = {};

  function navidromeLyrics(c) {
    return api('getLyricsBySongId', { id: c.id }).then(function (r) {
      var list = (r.lyricsList && r.lyricsList.structuredLyrics) || [];
      var pickOne = list.filter(function (l) { return l.synced; })[0] || list[0];
      if (!pickOne || !(pickOne.line || []).length) return null;
      var off = (pickOne.offset || 0) / 1000;
      return {
        synced: !!pickOne.synced,
        lines: pickOne.line.map(function (l) { return { t: (l.start || 0) / 1000 - off, end: null, text: l.value || '', words: null }; })
      };
    }).catch(function () { return null; });
  }

  function lrclibLyrics(c) {
    var q = new URLSearchParams({ artist_name: c.artist || '', track_name: c.title || '' });
    if (c.album) q.set('album_name', c.album);
    if (c.duration) q.set('duration', Math.round(c.duration));
    var get = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : null; }); };
    return get('https://lrclib.net/api/get?' + q).then(function (d) {
      if (d && (d.syncedLyrics || d.plainLyrics)) return d;
      // Not an exact match (other album name or length): search and take the closest length.
      var s = new URLSearchParams({ artist_name: c.artist || '', track_name: c.title || '' });
      return get('https://lrclib.net/api/search?' + s).then(function (list) {
        list = (list || []).filter(function (x) { return x.syncedLyrics || x.plainLyrics; });
        var near = function (x) { return Math.abs((x.duration || 0) - (c.duration || 0)); };
        list = list.filter(function (x) { return !c.duration || near(x) <= 8; });
        list.sort(function (a, b) { return (b.syncedLyrics ? 1 : 0) - (a.syncedLyrics ? 1 : 0) || near(a) - near(b); });
        return list[0] || null;
      });
    }).then(function (d) {
      if (!d) return null;
      if (d.instrumental) return { synced: false, lines: [{ t: 0, end: null, text: '♪', words: null }] };
      var words = d.lyricsfile ? parseLyricsFile(d.lyricsfile) : null;
      if (words && words.length) return { synced: true, lines: words };
      if (d.syncedLyrics) {
        var lines = parseLrc(d.syncedLyrics);
        if (lines.length) return { synced: true, lines: lines };
      }
      if (d.plainLyrics) return { synced: false, lines: d.plainLyrics.split('\n').map(function (t) { return { t: 0, end: null, text: t, words: null }; }) };
      return null;
    }).catch(function () { return null; });
  }

  // "[mm:ss.xx] text" lines (several time tags on one line are allowed).
  function parseLrc(text) {
    var out = [];
    text.split(/\r?\n/).forEach(function (row) {
      var tags = [], m, re = /\[(\d+):(\d+(?:\.\d+)?)\]/g, last = 0;
      while ((m = re.exec(row))) { tags.push(+m[1] * 60 + +m[2]); last = re.lastIndex; }
      var t = row.slice(last).trim();
      tags.forEach(function (s) { out.push({ t: s, end: null, text: t, words: null }); });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }

  // LRCLIB's "lyricsfile" (YAML) with word timing: lines: - text, start_ms, end_ms, words: - text, start_ms.
  function parseLyricsFile(yaml) {
    var unq = function (v) {
      v = v.trim();
      if (v[0] === "'") return v.slice(1, -1).replace(/''/g, "'");
      if (v[0] === '"') { try { return JSON.parse(v); } catch (e) { return v.slice(1, -1); } }
      return v;
    };
    var lines = [], line = null, word = null, inLines = false, last = null;
    yaml.split(/\r?\n/).forEach(function (row) {
      if (/^lines:\s*$/.test(row)) { inLines = true; return; }
      if (!inLines) return;
      if (/^\S/.test(row) && !/^- /.test(row)) { inLines = false; return; }
      var m;
      if ((m = /^- text:(.*)$/.exec(row))) { line = { t: 0, end: null, text: unq(m[1]), words: [] }; lines.push(line); word = null; last = 'line'; }
      else if (line && (m = /^ {2}start_ms:\s*(\d+)/.exec(row))) line.t = +m[1] / 1000;
      else if (line && (m = /^ {2}end_ms:\s*(\d+)/.exec(row))) line.end = +m[1] / 1000;
      else if (line && (m = /^ {2}- text:(.*)$/.exec(row))) { word = { t: line.t, text: unq(m[1]) }; line.words.push(word); last = 'word'; }
      else if (word && (m = /^ {4}start_ms:\s*(\d+)/.exec(row))) word.t = +m[1] / 1000;
      else if (/^\s{3,}\S/.test(row) && last) {
        // A long value folded onto the next line.
        if (last === 'word' && word) word.text += ' ' + row.trim(); else if (line) line.text += ' ' + row.trim();
      }
    });
    lines.forEach(function (l) {
      if (!l.words.length) { l.words = null; return; }
      // Words keep their trailing space only when quoted; make sure they are separated.
      l.words.forEach(function (w, i) { if (i < l.words.length - 1 && !/\s$/.test(w.text)) w.text += ' '; });
    });
    return lines;
  }

  function getLyrics(c) {
    if (lyricsCache[c.id]) return lyricsCache[c.id];
    var p = navidromeLyrics(c).then(function (nd) {
      if (nd && nd.synced) return nd;
      return lrclibLyrics(c).then(function (lr) {
        if (lr && (lr.synced || !nd)) return lr;
        return nd || lr;
      });
    });
    p.catch(function () { delete lyricsCache[c.id]; });
    lyricsCache[c.id] = p;
    return p;
  }

  // Index of the line being sung at time t (-1 before the first one).
  function lineAt(lines, t) {
    var i = -1;
    for (var k = 0; k < lines.length; k++) { if (lines[k].t <= t) i = k; else break; }
    return i;
  }

  var lyricsTimer = null;
  function stopLyricsLoop() { if (lyricsTimer) cancelAnimationFrame(lyricsTimer); lyricsTimer = null; }
  function lyricsLoop(fn) {
    stopLyricsLoop();
    var tick = function () { fn(audio.currentTime); lyricsTimer = requestAnimationFrame(tick); };
    tick();
  }

  function lyricsScreen() {
    var c = queue[pos];
    if (!c) { nowPlayingScreen(); return; }
    view.innerHTML = '<div class="view-title"><h1>' + esc(T.lyrics) + '</h1>' +
      '<span class="current">' + esc(c.title) + ' · ' + esc(c.artist) + '</span></div>' +
      '<div class="actions"><button type="button" id="b-karaoke" data-k="karaoke" data-start disabled>' + esc(T.karaokeBtn) + '</button></div>' +
      '<div id="lyrics" class="lyrics" data-song="' + esc(c.id) + '"><p class="notice">' + esc(T.lyricsSearching) + '</p></div>';
    $('#b-karaoke').addEventListener('click', function () { location.hash = '#/karaoke'; });
    restore();
    getLyrics(c).then(function (ly) {
      var box = $('#lyrics');
      if (!box || box.dataset.song !== c.id) return;
      if (!ly) { box.innerHTML = '<p class="notice">' + esc(T.noLyrics) + '</p>'; return; }
      box.innerHTML = (ly.synced ? '' : '<p class="notice">' + esc(T.lyricsNotSynced) + '</p>') +
        ly.lines.map(function (l, i) { return '<p class="ly" data-i="' + i + '">' + (esc(l.text) || '&nbsp;') + '</p>'; }).join('');
      // Unsynced lyrics: the box takes the focus so Up/Down scroll it.
      if (!ly.synced) { box.tabIndex = 0; box.dataset.k = 'lyrics'; box.setAttribute('data-start', ''); $('#b-karaoke').removeAttribute('data-start'); }
      else $('#b-karaoke').disabled = false;
      fitLyrics();
      if (document.activeElement === document.body || !view.contains(document.activeElement)) focusInitial();
      if (!ly.synced) return;
      var shown = -2;
      lyricsLoop(function (t) {
        var i = lineAt(ly.lines, t);
        if (i === shown) return;
        shown = i;
        box.querySelectorAll('.ly.now').forEach(function (e) { e.classList.remove('now'); });
        var e = box.querySelector('.ly[data-i="' + i + '"]');
        if (e) {
          e.classList.add('now');
          box.scrollTo({ top: e.offsetTop - box.clientHeight / 2 + e.offsetHeight / 2, behavior: 'smooth' });
        }
      });
    });
  }

  // The lyrics box fills the space left between the title and the player.
  function fitLyrics() {
    var box = $('#lyrics');
    if (!box) return;
    var player = $('#player');
    var bottom = player.hidden ? window.innerHeight : player.getBoundingClientRect().top;
    box.style.height = Math.max(160, bottom - box.getBoundingClientRect().top - 12) + 'px';
  }
  window.addEventListener('resize', fitLyrics);

  // Karaoke: full screen, the line being sung big and filling as it is sung (word by word when
  // the lyrics have word timing), the previous and next lines dimmed. "Remove voice" cancels
  // what is in the centre of the stereo mix (usually the lead voice) and keeps the bass.
  function karaokeScreen() {
    var c = queue[pos];
    if (!c) { nowPlayingScreen(); return; }
    document.body.classList.add('karaoke');
    view.innerHTML = '<div class="karaoke-view" data-song="' + esc(c.id) + '">' +
      '<p class="k-song">' + esc(c.title) + ' · ' + esc(c.artist) + '</p>' +
      '<div class="k-lines"><p class="k-prev"></p><p class="k-now">' + esc(T.lyricsSearching) + '</p><p class="k-next"></p><p class="k-next2"></p></div>' +
      '<div class="k-bar"><span></span></div>' +
      '<div class="actions k-actions">' +
      '<button type="button" id="k-toggle" data-k="k-toggle" data-start>' + (audio.paused ? '▶' : '⏸') + '</button>' +
      '<button type="button" id="k-voice" data-k="k-voice" aria-pressed="' + voiceOff + '">' + esc(T.removeVoice) + '</button>' +
      '<button type="button" id="k-exit" data-k="k-exit">' + esc(T.exitKaraoke) + '</button>' +
      '</div></div>';
    $('#k-toggle').addEventListener('click', toggle);
    $('#k-voice').addEventListener('click', function () {
      setVoiceOff(!voiceOff);
      this.setAttribute('aria-pressed', voiceOff);
      toast(voiceOff ? T.voiceRemoved : T.voiceBack);
    });
    $('#k-exit').addEventListener('click', function () { goBack(); });
    restore();
    var root = view.querySelector('.karaoke-view');
    getLyrics(c).then(function (ly) {
      if (!document.body.classList.contains('karaoke') || root.dataset.song !== c.id || !document.contains(root)) return;
      var now = root.querySelector('.k-now');
      if (!ly || !ly.synced) { now.textContent = ly ? T.lyricsNotSynced : T.noLyrics; return; }
      var lines = ly.lines.filter(function (l) { return l.text; });
      var prev = root.querySelector('.k-prev'), nx = root.querySelector('.k-next'), nx2 = root.querySelector('.k-next2');
      var bar = root.querySelector('.k-bar span');
      var shown = -2, spans = [], shownCount = '';
      var endOf = function (i) {
        var l = lines[i];
        var nextT = lines[i + 1] ? lines[i + 1].t : (audio.duration || l.t + 5);
        // Without an end time, a line lasts until the next one, but no more than ~8 s.
        return l.end || Math.min(nextT, l.t + Math.max(2, Math.min(8, (nextT - l.t) * 0.9)));
      };
      lyricsLoop(function (t) {
        var d = audio.duration || c.duration || 0;
        bar.style.width = (d ? Math.min(100, t / d * 100) : 0) + '%';
        var i = lineAt(lines, t);
        if (i !== shown) {
          shown = i;
          shownCount = '';
          var l = lines[i];
          prev.textContent = i > 0 ? lines[i - 1].text : '';
          if (l) {
            var parts = l.words || [{ t: l.t, text: l.text }];
            now.innerHTML = parts.map(function (w) { return '<span class="w">' + esc(w.text) + '</span>'; }).join('');
            spans = Array.prototype.map.call(now.querySelectorAll('.w'), function (s, k) {
              return { el: s, t: parts[k].t, end: parts[k + 1] ? parts[k + 1].t : endOf(i) };
            });
          } else {
            now.innerHTML = '<span class="k-wait">' + esc(c.title) + '</span>';
            spans = [];
          }
          nx.textContent = lines[i + 1] ? lines[i + 1].text : '';
          nx2.textContent = lines[i + 2] ? lines[i + 2].text : '';
        }
        spans.forEach(function (s) {
          var p = t >= s.end ? 100 : t <= s.t ? 0 : (t - s.t) / (s.end - s.t) * 100;
          s.el.style.setProperty('--p', p.toFixed(1) + '%');
        });
        // Countdown before the next line after a long pause (or before the first one).
        var waiting = lines[i + 1] && (i < 0 || t > endOf(i)) ? lines[i + 1].t - t : 0;
        root.classList.toggle('k-gap', waiting > 0);
        var count = waiting > 0 && waiting <= 3.5 ? String(Math.ceil(waiting)) : '';
        if (count !== shownCount) {
          shownCount = count;
          if (count) prev.innerHTML = '<span class="k-count">' + count + '</span>';
          else prev.textContent = i > 0 ? lines[i - 1].text : '';
        }
      });
    });
  }

  // Voice reduction with Web Audio: (left − right) cancels what is centred (the lead voice, but also
  // the bass and kick), so the centre below ~150 Hz is added back. The audio goes through Web Audio
  // only from the first time this is turned on.
  var voiceOff = false, voiceGraph = null;
  function setVoiceOff(on) {
    voiceOff = on;
    if (!voiceGraph) {
      if (!on) return;
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) { voiceOff = false; return; }
      var ctx = new Ctx();
      var src = ctx.createMediaElementSource(audio);
      var split = ctx.createChannelSplitter(2);
      var side = ctx.createGain();            // L − R
      var inv = ctx.createGain(); inv.gain.value = -1;
      var mid = ctx.createGain(); mid.gain.value = 0.5;   // (L + R) / 2, bass only
      var low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 150;
      var out = ctx.createGain();
      out.channelCount = 1; out.channelCountMode = 'explicit';   // same signal on both speakers
      split.connect(side, 0); split.connect(inv, 1); inv.connect(side);
      split.connect(mid, 0); split.connect(mid, 1); mid.connect(low);
      side.connect(out); low.connect(out);
      out.connect(ctx.destination);
      voiceGraph = { ctx: ctx, src: src, split: split };
      audio.addEventListener('play', function () { if (ctx.state === 'suspended') ctx.resume(); });
    }
    var g = voiceGraph;
    g.src.disconnect();
    g.src.connect(voiceOff ? g.split : g.ctx.destination);
    if (g.ctx.state === 'suspended') g.ctx.resume();
  }

  // ---------- Playlists (stored in Navidrome) ----------
  function playlistsScreen() {
    loading();
    api('getPlaylists').then(function (r) {
      var pls = (r.playlists && r.playlists.playlist) || [];
      pls.sort(function (a, b) { return String(b.changed || '').localeCompare(String(a.changed || '')); });
      view.innerHTML = '<div class="view-title"><h1>' + esc(T.playlists) + '</h1><span class="detail">' + pls.length + '</span></div>' +
        (pls.length ? '<div class="grid">' + pls.map(function (p, i) {
          return '<a class="card" href="#/playlist/' + encodeURIComponent(p.id) + '" data-k="pl-' + esc(p.id) + '"' + (i === 0 ? ' data-start' : '') + '>' +
            img(cover(p.coverArt || p.id, 300), '') +
            '<span class="name">' + esc(p.name) + '</span>' +
            '<span class="detail">' + esc(T.songs(p.songCount || 0)) + ' · ' + dur(p.duration) + '</span></a>';
        }).join('') + '</div>'
          : '<p class="notice">' + esc(T.noPlaylists) + '</p>');
      restore();
    }).catch(error);
  }

  function playlistScreen(id) {
    loading();
    api('getPlaylist', { id: id }).then(function (r) {
      var p = r.playlist;
      var songs = p.entry || [];
      view.innerHTML =
        '<div class="hero">' + img(cover(p.coverArt || p.id, 500), '') +
        '<div><p class="detail">' + esc(T.playlist) + '</p><h1>' + esc(p.name) + '</h1>' +
        '<p class="detail">' + esc(T.songs(songs.length)) + ' · ' + dur(p.duration) + '</p>' +
        '<div class="actions">' +
        '<button type="button" data-k="play" data-start id="b-play">' + esc(T.play) + '</button>' +
        '<button type="button" data-k="shuffle" id="b-shuffle">' + esc(T.shuffle) + '</button></div></div></div>' +
        '<ol class="tracks">' + songs.map(function (c, i) {
          return trackRow(c, i, i + 1, esc(c.title) + '<span class="detail"> · ' + esc(c.artist) + '</span>');
        }).join('') + '</ol>';
      $('#b-play').addEventListener('click', function () { play(songs, 0); });
      $('#b-shuffle').addEventListener('click', function () { play(shuffle(songs.slice()), 0); });
      bindTracks(view, songs, function (i) { play(songs, i); });
      markCurrent();
      restore();
    }).catch(error);
  }

  // Dialog over the screen; Back closes it and focus returns to where it was.
  var focusBefore = null;
  function openDialog(html) {
    if (dialog.hidden) focusBefore = document.activeElement;
    dialog.querySelector('.box').innerHTML = html;
    dialog.hidden = false;
    focusInitial();
  }
  function closeDialog() {
    dialog.hidden = true;
    dialog.querySelector('.box').innerHTML = '';
    if (focusBefore && document.contains(focusBefore)) focus(focusBefore); else focusInitial();
    focusBefore = null;
  }

  var toastTimer;
  function toast(text) {
    var a = $('#toast');
    a.textContent = text;
    a.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { a.hidden = true; }, 3500);
  }

  // Choose where to add songs: the queue (if withQueue), one of your playlists or a new one.
  function addTo(songs, what, withQueue) {
    if (!songs.length) return;
    api('getPlaylists').then(function (r) {
      var pls = ((r.playlists && r.playlists.playlist) || []).filter(function (p) { return p.owner === session.u && !p.readonly; });   // playlists imported from .m3u files are read-only
      pls.sort(function (a, b) { return String(b.changed || '').localeCompare(String(a.changed || '')); });
      openDialog('<h2>' + esc(T.addTo(what)) + '</h2><div class="options">' +
        (withQueue ? '<button type="button" data-act="queue" data-start>' + esc(T.playQueue) + '</button>' : '') +
        '<button type="button" data-act="new"' + (withQueue ? '' : ' data-start') + '>' + esc(T.newPlaylistBtn) + '</button>' +
        pls.map(function (p) {
          return '<button type="button" data-pl="' + esc(p.id) + '" data-name="' + esc(p.name) + '">' + esc(p.name) +
            '<span class="detail"> · ' + esc(T.songs(p.songCount || 0)) + '</span></button>';
        }).join('') +
        '<button type="button" data-act="cancel">' + esc(T.cancel) + '</button></div>');
      dialog.querySelectorAll('.options button').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.dataset.act === 'cancel') { closeDialog(); return; }
          if (b.dataset.act === 'queue') { enqueue(songs); closeDialog(); return; }
          if (b.dataset.act === 'new') { newPlaylist(songs); return; }
          api('updatePlaylist', { playlistId: b.dataset.pl, songIdToAdd: songs.map(function (c) { return c.id; }) }, null, true).then(function () {
            closeDialog();
            toast(T.addedTo(songs.length, b.dataset.name));
          }).catch(function (e) { toast(T.addFailed + e.message); });
        });
      });
    }).catch(function (e) { toast(T.playlistsFailed + e.message); });
  }

  function newPlaylist(songs) {
    var suggested = T.defaultPlaylistName(new Date());
    // Focus starts on the name (OK opens the keyboard); left empty, the suggested name is used.
    openDialog('<h2>' + esc(T.newPlaylist) + '</h2><form id="f-new" class="options">' +
      '<label class="detail">' + esc(T.playlistName) + '<input id="n-name" placeholder="' + esc(suggested) + '" autocomplete="off" data-start></label>' +
      '<button type="submit">' + esc(T.save) + '</button>' +
      '<button type="button" data-act="cancel">' + esc(T.cancel) + '</button></form>');
    dialog.querySelector('[data-act="cancel"]').addEventListener('click', closeDialog);
    $('#f-new').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = $('#n-name').value.trim() || suggested;
      api('createPlaylist', { name: name, songId: songs.map(function (c) { return c.id; }) }, null, true).then(function () {
        closeDialog();
        toast(T.created(name, songs.length));
      }).catch(function (e) { toast(T.createFailed + e.message); });
    });
  }

  function enqueue(songs) {
    if (pos < 0) { play(songs, 0); return; }
    queue = queue.concat(songs);
    toast(T.addedToQueue(songs.length));
    if (location.hash === '#/now-playing') {
      remember();
      nowPlayingScreen();
    }
  }

  // ---------- Routes ----------
  function route() {
    if (!session) { loginScreen(); return; }
    $('#menu').hidden = false;
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    var name = parts[0] || 'artists';
    document.querySelectorAll('#menu a').forEach(function (a) {
      a.classList.toggle('active', a.dataset.route === name || (name === 'artist' || name === 'album') && a.dataset.route === 'artists' ||
        name === 'genre' && a.dataset.route === 'genres' ||
        name === 'playlist' && a.dataset.route === 'playlists');
    });
    if (!dialog.hidden) { dialog.hidden = true; focusBefore = null; }
    stopLyricsLoop();
    document.body.classList.remove('karaoke');
    if (name === 'artist') artistScreen(decodeURIComponent(parts[1] || ''));
    else if (name === 'playlists') playlistsScreen();
    else if (name === 'playlist') playlistScreen(decodeURIComponent(parts[1] || ''));
    else if (name === 'album') albumScreen(decodeURIComponent(parts[1] || ''));
    else if (name === 'search') searchScreen();
    else if (name === 'genres') genresScreen();
    else if (name === 'genre') genreScreen(decodeURIComponent(parts[1] || ''));
    else if (name === 'now-playing') nowPlayingScreen();
    else if (name === 'lyrics') lyricsScreen();
    else if (name === 'karaoke') karaokeScreen();
    else artistsScreen();
  }
  window.addEventListener('hashchange', function (ev) {
    // Save the focus of the screen being left before drawing the new one.
    var before = ev.oldURL.indexOf('#') >= 0 ? ev.oldURL.slice(ev.oldURL.indexOf('#')) : '';
    var cur = document.activeElement;
    memory[before] = { k: cur && cur.dataset ? cur.dataset.k : null, y: window.scrollY };
    trackTrail();
    route();
  });

  // ---------- Sign in ----------
  function loginScreen() {
    $('#menu').hidden = true;
    $('#player').hidden = true;
    view.innerHTML = '<form id="f-login" class="login">' +
      '<h1>' + esc(T.signIn) + '</h1><p class="detail">' + esc(T.signInHint) + '</p>' +
      '<label>' + esc(T.username) + '<input id="l-u" autocomplete="username" autocapitalize="none" data-start required></label>' +
      '<label>' + esc(T.password) + '<input id="l-p" type="password" autocomplete="current-password" required></label>' +
      '<button type="submit">' + esc(T.signIn) + '</button><p id="l-error" class="error" role="alert"></p>' +
      (tvApp ? '<button type="button" id="l-server" class="secondary">' + esc(T.changeServer) + '</button>' : '') +
      '</form>';
    if (tvApp) $('#l-server').addEventListener('click', function () { tvApp.changeServer(); });
    $('#f-login').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var u = $('#l-u').value.trim(), p = $('#l-p').value;
      var s = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      var cred = { u: u, s: s, t: md5(p + s) };
      $('#l-error').textContent = T.checking;
      api('ping', {}, cred).then(function () {
        session = cred;
        localStorage.setItem('session', JSON.stringify(session));
        if (!location.hash) location.hash = '#/artists'; else route();
      }).catch(function (e) {
        $('#l-error').textContent = e.code === 40 ? T.badLogin : T.loginFailed + e.message;
      });
    });
    focusInitial();
  }

  function signOut() {
    audio.pause();
    audio.removeAttribute('src');
    queue = []; pos = -1;
    session = null;
    artistsCache = null;
    localStorage.removeItem('session');
    loginScreen();
  }
  $('#sign-out').addEventListener('click', signOut);

  // ---------- Player ----------
  var queue = [], pos = -1;
  // Everything is streamed untouched (format=raw) and decoded on the TV, so a DAC gets the
  // original stream. Only formats the WebView can't decode (WavPack, APE, DSD…) are converted
  // by the server, and to FLAC so they stay lossless.
  var TRANSCODE = { wv: 1, ape: 1, wma: 1, dsf: 1, dff: 1, mpc: 1, tta: 1, shn: 1, aif: 1, aiff: 1 };

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function play(list, i) {
    queue = list.slice();
    playAt(i);
  }

  function playAt(i) {
    if (i < 0 || i >= queue.length) return;
    pos = i;
    var c = queue[pos];
    var extra = { id: c.id, format: 'raw' };
    if (TRANSCODE[String(c.suffix || '').toLowerCase()]) extra.format = 'flac';
    audio.src = url('stream', extra);
    audio.play().catch(function () {});
    showCurrent();
  }

  function next() {
    if (pos + 1 < queue.length) playAt(pos + 1);
    else nextAlbum();
  }

  // When the queue runs out, keep the music going with the artist's next album (by year;
  // after the last one, back to the first).
  var findingAlbum = false;
  function nextAlbum() {
    var c = queue[queue.length - 1];
    if (!c || !c.albumId || findingAlbum) return;
    findingAlbum = true;
    api('getAlbum', { id: c.albumId }).then(function (r) {
      return api('getArtist', { id: r.album.artistId });
    }).then(function (r) {
      var albums = ((r.artist && r.artist.album) || []).slice().sort(function (a, b) {
        return (a.year || 0) - (b.year || 0) || String(a.name).localeCompare(String(b.name));
      });
      var i = albums.map(function (a) { return a.id; }).indexOf(c.albumId);
      var n = albums[(i + 1) % albums.length];
      return n && api('getAlbum', { id: n.id });
    }).then(function (r) {
      findingAlbum = false;
      var songs = (r && r.album && r.album.song) || [];
      if (songs.length) play(songs, 0);
    }).catch(function () { findingAlbum = false; });
  }
  function prev() {
    if (audio.currentTime > 5 || pos <= 0) audio.currentTime = 0;
    else playAt(pos - 1);
  }
  function toggle() {
    if (!audio.src) return;
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  }

  function showCurrent() {
    var c = queue[pos];
    var player = $('#player');
    if (!c) { player.hidden = true; document.body.classList.remove('with-player'); return; }
    player.hidden = false;
    document.body.classList.add('with-player');
    fitCarousel();
    $('#pl-cover').src = cover(c.coverArt || c.albumId, 120);
    $('#pl-title').textContent = c.title;
    $('#pl-artist').textContent = c.artist + (c.album ? ' — ' + c.album : '');
    document.title = c.title + ' · ' + c.artist;
    tellAppTrack(c);
    markCurrent();
    if (location.hash === '#/now-playing' && $('#np-title') && $('#np-title').textContent !== c.title) {
      remember();
      nowPlayingScreen();
    }
    var song = view.querySelector('#lyrics, .karaoke-view');
    if (song && song.dataset.song !== c.id) { remember(); route(); }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: c.title, artist: c.artist, album: c.album,
        artwork: [{ src: cover(c.coverArt || c.albumId, 512), sizes: '512x512' }]
      });
    }
  }

  // Highlights the playing song in the visible lists.
  function markCurrent() {
    var c = queue[pos];
    view.querySelectorAll('.track').forEach(function (b) {
      var on = c && (b.dataset.k === 'c-' + c.id || b.dataset.k === 'q-' + pos);
      b.classList.toggle('playing', !!on);
    });
  }

  // The Android app keeps the screen on (no screensaver) only while music is playing.
  // It also mirrors the player in Android's media session, so the Assistant and the system see Navitune.
  function tellApp() { if (tvApp && tvApp.setPlaying) tvApp.setPlaying(!audio.paused && !audio.ended); }
  function tellAppTrack(c) {
    if (tvApp && tvApp.setTrack) tvApp.setTrack(c.title || '', c.artist || '', c.album || '', Math.round((c.duration || 0) * 1000));
  }

  // Commands from Android's media session (Assistant, system media controls).
  window.mediaControl = function (action) {
    if (action === 'play') { if (audio.src) audio.play().catch(function () {}); }
    else if (action === 'pause') audio.pause();
    else if (action === 'next') next();
    else if (action === 'previous') prev();
  };

  // "Play <something>" from the Assistant: an album or artist with that name, otherwise the songs found.
  window.playFromSearch = function (query) {
    query = String(query || '').trim();
    if (!session) return;
    if (!query) { window.mediaControl('play'); return; }
    toast('🎤 ' + query);
    Promise.all([api('search3', { query: query, artistCount: 10, albumCount: 10, songCount: 100 }), allArtists()]).then(function (rs) {
      var s = rs[0].searchResult3 || {};
      var ar = s.artist || [], al = s.album || [], so = s.song || [];
      var qn = plain(query);
      var same = function (x) { return plain(x.name) === qn; };
      var artist = ar.filter(same)[0], album = al.filter(same)[0];
      if (!artist && !album) artist = ar[0] || (!al.length && !so.length ? similarArtists(query, rs[1])[0] : null);
      if (!artist && !album) album = al[0];
      if (album && !artist) {
        location.hash = '#/album/' + encodeURIComponent(album.id);
        return api('getAlbum', { id: album.id }).then(function (r) { play(r.album.song || [], 0); });
      }
      if (artist) {
        location.hash = '#/artist/' + encodeURIComponent(artist.id);
        return api('getArtist', { id: artist.id }).then(function (r) { return playAlbums(r.artist.album || [], true); });
      }
      if (so.length) { play(so, 0); return; }
      toast(T.noResults);
    }).catch(function (e) { toast(T.loadFailed + e.message); });
  };

  audio.addEventListener('ended', function () { next(); tellApp(); });
  audio.addEventListener('play', function () { $('#pl-toggle').textContent = '⏸'; if ($('#k-toggle')) $('#k-toggle').textContent = '⏸'; tellApp(); });
  audio.addEventListener('pause', function () { $('#pl-toggle').textContent = '▶'; if ($('#k-toggle')) $('#k-toggle').textContent = '▶'; tellApp(); });
  audio.addEventListener('timeupdate', function () {
    var d = audio.duration || (queue[pos] && queue[pos].duration) || 0;
    $('#pl-time').textContent = dur(audio.currentTime);
    $('#pl-duration').textContent = dur(d);
    var pct = d ? Math.min(100, audio.currentTime / d * 100) : 0;
    $('#pl-progress').style.width = pct + '%';
    $('#pl-seek').setAttribute('aria-valuenow', Math.round(pct));
  });
  audio.addEventListener('error', function () {
    // If a song can't be played, skip to the next one.
    if (pos + 1 < queue.length) setTimeout(next, 1000);
  });

  $('#pl-toggle').addEventListener('click', toggle);
  $('#pl-next').addEventListener('click', next);
  $('#pl-prev').addEventListener('click', prev);
  $('#to-controls').addEventListener('click', function () { focus($('#pl-toggle')); });
  $('#pl-add').addEventListener('click', function () {
    var c = queue[pos];
    if (c) addTo([c], T.quote(c.title), false);
  });
  $('#pl-lyrics').addEventListener('click', function () { location.hash = '#/lyrics'; });
  $('#pl-seek').addEventListener('blur', function () { this.classList.remove('seeking'); });
  $('#pl-seek').addEventListener('click', function (ev) {
    var b = this.querySelector('.bar').getBoundingClientRect();
    if (audio.duration && ev.clientX >= b.left && ev.clientX <= b.right) {
      audio.currentTime = (ev.clientX - b.left) / b.width * audio.duration;
    }
  });

  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', function () { audio.play(); });
    navigator.mediaSession.setActionHandler('pause', function () { audio.pause(); });
    navigator.mediaSession.setActionHandler('nexttrack', next);
    navigator.mediaSession.setActionHandler('previoustrack', prev);
  }

  // The logo and the app name reload the site from the start.
  $('#logo').addEventListener('click', function (ev) {
    ev.preventDefault();
    location.href = '/';
  });

  route();
})();
