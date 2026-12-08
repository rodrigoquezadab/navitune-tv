// UI strings. English is the default; Spanish is used when the TV or browser language is Spanish.
// To add a language, copy the `en` block, translate it and add a check in `pick()`.
(function () {
  'use strict';

  var en = {
    title: 'Navitune TV',
    reload: 'Reload',
    artists: 'Artists',
    search: 'Search',
    playlists: 'Playlists',
    nowPlaying: 'Now playing',
    signOut: 'Sign out',
    controls: 'Controls',
    controlsShortcut: 'Shortcut to the playback controls',
    goToControls: 'Go to the playback controls',
    previous: 'Previous',
    playPause: 'Play or pause',
    next: 'Next',
    addCurrent: 'Add this song to a playlist',
    seekLabel: 'Position (OK, then left/right skips 10 s)',
    seekHint: '◀ ▶ 10 s · OK to exit',

    loading: 'Loading…',
    serverError: 'Server error',
    loadFailed: 'Could not load: ',
    retry: 'Retry',
    albums: function (n) { return n + (n === 1 ? ' album' : ' albums'); },
    songs: function (n) { return n + (n === 1 ? ' song' : ' songs'); },
    jumpToLetter: 'Jump to letter',
    rows: 'Rows',
    artist: 'Artist',
    album: 'Album',
    playlist: 'Playlist',
    playAll: '▶ Play all',
    play: '▶ Play',
    shuffle: '🔀 Shuffle',
    addPlaylistBtn: '＋ Playlist',
    addToPlaylist: 'Add to a playlist',
    quote: function (s) { return '“' + s + '”'; },
    theAlbum: function (name) { return 'the album “' + name + '”'; },
    searchPlaceholder: 'Artist, album or song',
    voiceSearch: 'Search by voice',
    searchAlbums: 'Albums',
    genres: 'Genres',
    genre: 'Genre',
    noGenres: 'Your library has no genre tags.',
    searchSongs: 'Songs',
    similarArtists: 'Similar names',
    noResults: 'No results.',
    nothingPlaying: 'Nothing is playing. Pick an album or a song.',
    goToArtists: 'Go to Artists',
    queueTitle: function (n) { return 'Queue · ' + en.songs(n); },
    saveAsPlaylist: '💾 Save as playlist',
    theQueue: function (n) { return 'the queue (' + en.songs(n) + ')'; },
    noPlaylists: 'No playlists yet. In “Now playing” use “Save as playlist”, or “＋” on any song or album.',
    addTo: function (what) { return 'Add ' + what + ' to…'; },
    playQueue: 'Play queue',
    newPlaylistBtn: '＋ New playlist…',
    cancel: 'Cancel',
    addedTo: function (n, name) { return en.songs(n) + ' added to “' + name + '”'; },
    addedToQueue: function (n) { return en.songs(n) + ' added to the queue'; },
    addFailed: 'Could not add: ',
    playlistsFailed: 'Could not read the playlists: ',
    newPlaylist: 'New playlist',
    playlistName: 'Playlist name',
    defaultPlaylistName: function (d) {
      return 'Playlist ' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    },
    save: 'Save',
    created: function (name, n) { return 'Playlist “' + name + '” created with ' + en.songs(n); },
    createFailed: 'Could not create it: ',
    signIn: 'Sign in',
    signInHint: 'Use your Navidrome account.',
    username: 'Username',
    password: 'Password',
    checking: 'Checking…',
    badLogin: 'Wrong username or password.',
    loginFailed: 'Could not sign in: ',
    changeServer: 'Change server'
  };

  var es = {
    title: 'Navitune TV',
    reload: 'Recargar',
    artists: 'Artistas',
    search: 'Buscar',
    playlists: 'Playlists',
    nowPlaying: 'Reproduciendo',
    signOut: 'Salir',
    controls: 'Controles',
    controlsShortcut: 'Atajo a los controles de reproducción',
    goToControls: 'Ir a los controles de reproducción',
    previous: 'Anterior',
    playPause: 'Reproducir o pausar',
    next: 'Siguiente',
    addCurrent: 'Agregar esta canción a una playlist',
    seekLabel: 'Posición (OK y luego izquierda/derecha adelanta o retrocede 10 s)',
    seekHint: '◀ ▶ 10 s · OK para salir',

    loading: 'Cargando…',
    serverError: 'Error del servidor',
    loadFailed: 'No se pudo cargar: ',
    retry: 'Reintentar',
    albums: function (n) { return n + (n === 1 ? ' disco' : ' discos'); },
    songs: function (n) { return n + (n === 1 ? ' canción' : ' canciones'); },
    jumpToLetter: 'Ir a la letra',
    rows: 'Filas',
    artist: 'Artista',
    album: 'Disco',
    playlist: 'Playlist',
    playAll: '▶ Reproducir todo',
    play: '▶ Reproducir',
    shuffle: '🔀 Aleatorio',
    addPlaylistBtn: '＋ Playlist',
    addToPlaylist: 'Agregar a una playlist',
    quote: function (s) { return '«' + s + '»'; },
    theAlbum: function (name) { return 'el disco «' + name + '»'; },
    searchPlaceholder: 'Artista, disco o canción',
    voiceSearch: 'Buscar por voz',
    searchAlbums: 'Discos',
    genres: 'Géneros',
    genre: 'Género',
    noGenres: 'La biblioteca no tiene etiquetas de género.',
    searchSongs: 'Canciones',
    similarArtists: 'Nombres parecidos',
    noResults: 'Sin resultados.',
    nothingPlaying: 'No hay nada en reproducción. Elige un disco o una canción.',
    goToArtists: 'Ir a Artistas',
    queueTitle: function (n) { return 'Cola · ' + es.songs(n); },
    saveAsPlaylist: '💾 Guardar como playlist',
    theQueue: function (n) { return 'la cola (' + es.songs(n) + ')'; },
    noPlaylists: 'Todavía no hay playlists. En «Reproduciendo» usa «Guardar como playlist», o «＋» en cualquier canción o disco.',
    addTo: function (what) { return 'Agregar ' + what + ' a…'; },
    playQueue: 'Cola de reproducción',
    newPlaylistBtn: '＋ Nueva playlist…',
    cancel: 'Cancelar',
    addedTo: function (n, name) { return es.songs(n) + (n === 1 ? ' agregada' : ' agregadas') + ' a «' + name + '»'; },
    addedToQueue: function (n) { return es.songs(n) + (n === 1 ? ' agregada' : ' agregadas') + ' a la cola'; },
    addFailed: 'No se pudo agregar: ',
    playlistsFailed: 'No se pudieron leer las playlists: ',
    newPlaylist: 'Nueva playlist',
    playlistName: 'Nombre de la playlist',
    defaultPlaylistName: function (d) {
      return 'Playlist ' + String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear();
    },
    save: 'Guardar',
    created: function (name, n) { return 'Playlist «' + name + '» creada con ' + es.songs(n); },
    createFailed: 'No se pudo crear: ',
    signIn: 'Entrar',
    signInHint: 'Con tu usuario de Navidrome.',
    username: 'Usuario',
    password: 'Contraseña',
    checking: 'Comprobando…',
    badLogin: 'Usuario o contraseña incorrectos.',
    loginFailed: 'No se pudo entrar: ',
    changeServer: 'Cambiar servidor'
  };

  function pick() {
    var langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
    return /^es\b/i.test(langs[0]) ? { code: 'es', strings: es } : { code: 'en', strings: en };
  }

  var lang = pick();
  document.documentElement.lang = lang.code;
  window.T = lang.strings;

  // Static text in index.html: data-i18n (text), data-i18n-label (aria-label),
  // data-i18n-title (title) and data-i18n-hint (data-hint, shown by CSS).
  function apply() {
    var T = window.T;
    document.querySelectorAll('[data-i18n]').forEach(function (e) { e.textContent = T[e.dataset.i18n]; });
    document.querySelectorAll('[data-i18n-label]').forEach(function (e) { e.setAttribute('aria-label', T[e.dataset.i18nLabel]); });
    document.querySelectorAll('[data-i18n-title]').forEach(function (e) { e.title = T[e.dataset.i18nTitle]; });
    document.querySelectorAll('[data-i18n-hint]').forEach(function (e) { e.dataset.hint = T[e.dataset.i18nHint]; });
  }
  window.applyI18n = apply;
})();
