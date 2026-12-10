package io.github.rodrigoquezadab.navitunetv;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.app.SearchManager;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Opens the Navitune TV web app (served next to Navidrome) full screen.
 * On first launch it asks for the server address and remembers it.
 * The web app already handles the remote: arrows, OK, Back and media keys.
 */
public class MainActivity extends Activity {

    private static final String PREFS = "navitune";
    private static final String KEY_SERVER = "server";
    private static final int VOICE_REQUEST = 1;

    private WebView web;
    private SharedPreferences prefs;
    private boolean onSetup;
    private SpeechRecognizer recognizer;
    private MediaSession media;
    private boolean playing;
    private String pendingSearch;   // "play X" that arrived before the web app was ready
    private final boolean spanish = "es".equals(Locale.getDefault().getLanguage());

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        WebView.setWebContentsDebuggingEnabled(true);    // inspectable over adb (only from a computer the TV already trusts)
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#111318"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                    // the Navidrome session lives in localStorage
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);       // always the latest version of the web app
        web.addJavascriptInterface(new Bridge(), "NavituneTV");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return false;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) showOffline();
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (pendingSearch != null && !onSetup) {
                    final String q = pendingSearch;
                    pendingSearch = null;
                    web.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            playFromSearch(q);
                        }
                    }, 1500);
                }
            }
        });
        setUpMediaSession();
        handleIntent(getIntent());
        setContentView(web);
        web.requestFocus(View.FOCUS_DOWN);
        String server = prefs.getString(KEY_SERVER, null);
        if (server == null) showSetup();
        else if (state != null) web.restoreState(state);
        else web.loadUrl(server);
    }

    private String tr(String en, String es) {
        return spanish ? es : en;
    }

    private static String esc(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    private static final String PAGE_STYLE = "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
        + "<style>body{margin:0;background:#111318;color:#eef0f4;font:28px system-ui,sans-serif;display:flex;flex-direction:column;"
        + "align-items:center;justify-content:center;height:100vh;gap:1em;text-align:center}"
        + "input,button{font:inherit;padding:.5em .8em;border-radius:.4em;border:1px solid #2d3340;background:#1b1e26;color:inherit}"
        + "input{width:min(22em,80vw)}button{border:0;background:#252a35}button.main{background:#4cc2ff;color:#0b1a24;font-weight:700}"
        + ":focus{outline:.2em solid #4cc2ff;outline-offset:.12em}.hint{color:#9aa2b1;font-size:.7em;max-width:30em}</style>"
        // Up/Down move between the fields; the TV keyboard opens with OK.
        + "<script>document.addEventListener('keydown',function(e){var l=[].slice.call(document.querySelectorAll('input,button'));"
        + "var i=l.indexOf(document.activeElement);if(e.key==='ArrowDown'&&i<l.length-1){l[i+1].focus();e.preventDefault()}"
        + "else if(e.key==='ArrowUp'&&i>0){l[i-1].focus();e.preventDefault()}});</script>";

    // ---------- Media session: lets the Assistant and the system control Navitune ----------

    private void setUpMediaSession() {
        media = new MediaSession(this, "Navitune TV");
        media.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        media.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { js("window.mediaControl && window.mediaControl('play')"); }
            @Override public void onPause() { js("window.mediaControl && window.mediaControl('pause')"); }
            @Override public void onStop() { js("window.mediaControl && window.mediaControl('pause')"); }
            @Override public void onSkipToNext() { js("window.mediaControl && window.mediaControl('next')"); }
            @Override public void onSkipToPrevious() { js("window.mediaControl && window.mediaControl('previous')"); }
            @Override public void onPlayFromSearch(String query, Bundle extras) {
                Log.i("Navitune", "assistant play from search: " + query);
                playFromSearch(query);
            }
        });
        updateMediaState();
        media.setActive(true);
    }

    private void updateMediaState() {
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS
            | PlaybackState.ACTION_PLAY_FROM_SEARCH;
        media.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
            .build());
    }

    private void js(final String code) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                web.evaluateJavascript(code, null);
            }
        });
    }

    private void playFromSearch(String query) {
        js("window.playFromSearch && window.playFromSearch(" + JSONObject.quote(query == null ? "" : query) + ")");
    }

    /** "Play X on Navitune TV" from the Assistant can also arrive as an intent. */
    private void handleIntent(Intent i) {
        if (i == null || !"android.media.action.MEDIA_PLAY_FROM_SEARCH".equals(i.getAction())) return;
        String q = i.getStringExtra(SearchManager.QUERY);
        Log.i("Navitune", "assistant intent play from search: " + q);
        pendingSearch = q == null ? "" : q;
        if (web.getUrl() != null && !onSetup && web.getProgress() == 100) {
            pendingSearch = null;
            playFromSearch(q);
        }
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        handleIntent(i);
    }

    /** First launch (or "Change server"): asks for the address of the Navitune TV web app. */
    private void showSetup() {
        onSetup = true;
        String current = prefs.getString(KEY_SERVER, "http://");
        String html = PAGE_STYLE
            + "<h1 style='margin:0'>Navitune TV</h1>"
            + "<form onsubmit=\"NavituneTV.saveServer(document.getElementById('u').value);return false\">"
            + "<div>" + tr("Server address", "Dirección del servidor") + "</div>"
            + "<p><input id=u type=url autofocus value=\"" + esc(current) + "\" placeholder='http://192.168.1.10:9190'></p>"
            + "<button class=main type=submit>" + tr("Connect", "Conectar") + "</button></form>"
            + "<div class=hint>" + tr("The address where the Navitune TV web app runs, next to Navidrome (see the README).",
                "La dirección donde corre la app web de Navitune TV, junto a Navidrome (ver el README).") + "</div>"
            + "<script>var u=document.getElementById('u');u.focus();u.setSelectionRange(u.value.length,u.value.length)</script>";
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    /** Shown when the server doesn't answer; OK retries. */
    private void showOffline() {
        onSetup = false;
        String server = prefs.getString(KEY_SERVER, "");
        String html = PAGE_STYLE
            + "<div>" + tr("Could not connect to", "No se pudo conectar con") + "<br><b>" + esc(server) + "</b></div>"
            + "<div style='display:flex;gap:.6em;flex-direction:column'>"
            + "<button class=main autofocus onclick=\"location.href='" + esc(server) + "'\">" + tr("Retry", "Reintentar") + "</button>"
            + "<button onclick='NavituneTV.changeServer()'>" + tr("Change server", "Cambiar servidor") + "</button></div>"
            + "<script>document.querySelector('button').focus()</script>";
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    static String normalize(String url) {
        url = url == null ? "" : url.trim();
        if (url.isEmpty() || url.equals("http://") || url.equals("https://")) return null;
        if (!url.matches("(?i)^https?://.*")) url = "http://" + url;
        if (!url.endsWith("/")) url += "/";
        return url;
    }

    /** Called from JavaScript (on a background thread). */
    private class Bridge {
        @JavascriptInterface
        public void saveServer(final String url) {
            final String server = normalize(url);
            if (server == null) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    prefs.edit().putString(KEY_SERVER, server).apply();
                    onSetup = false;
                    web.clearHistory();
                    web.loadUrl(server);
                }
            });
        }

        @JavascriptInterface
        public void changeServer() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    showSetup();
                }
            });
        }

        /** True when the TV has a speech recognizer (on Android TV, the same one as the remote's mic). */
        @JavascriptInterface
        public boolean canVoiceSearch() {
            return SpeechRecognizer.isRecognitionAvailable(MainActivity.this) || voiceIntent() != null;
        }

        /** Opens the system voice input; the text (or null) goes back to window.onVoiceResult(text). */
        @JavascriptInterface
        public void voiceSearch() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    startVoiceSearch();
                }
            });
        }

        /** Keeps the screen on (no screensaver) only while music is playing, and updates the media session. */
        @JavascriptInterface
        public void setPlaying(final boolean now) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    playing = now;
                    if (now) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    updateMediaState();
                }
            });
        }

        /** Current song, shown by the system (and known to the Assistant). */
        @JavascriptInterface
        public void setTrack(final String title, final String artist, final String album, final long durationMs) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    media.setMetadata(new MediaMetadata.Builder()
                        .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                        .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                        .putString(MediaMetadata.METADATA_KEY_ALBUM, album)
                        .putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs)
                        .build());
                }
            });
        }
    }

    /**
     * Speech recognition intent, aimed at the system's default recognizer when possible
     * (on Android TV several apps answer it and Android would otherwise show a chooser).
     */
    private Intent voiceIntent() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, tr("Say an artist, album or song", "Di un artista, disco o canción"));
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        List<ResolveInfo> found = getPackageManager().queryIntentActivities(i, 0);
        if (found.isEmpty()) return null;
        ResolveInfo pick = found.get(0);
        ComponentName def = ComponentName.unflattenFromString(
            String.valueOf(Settings.Secure.getString(getContentResolver(), "voice_recognition_service")));
        if (def != null) {
            for (ResolveInfo r : found) {
                if (r.activityInfo.packageName.equals(def.getPackageName())) { pick = r; break; }
            }
        }
        i.setClassName(pick.activityInfo.packageName, pick.activityInfo.name);
        return i;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Log.i("Navitune", "voice result " + request + " " + result + " " + (data == null ? "no data" : String.valueOf(data.getExtras())));
        if (request != VOICE_REQUEST) return;
        // Always answer (null when nothing was recognized) so the web app can resume the music.
        ArrayList<String> heard = result == RESULT_OK && data != null ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        deliverVoice(heard == null || heard.isEmpty() ? null : heard.get(0));
    }

    /** Sends the recognized text (or null) to the web app, once this activity is in front again. */
    private void deliverVoice(String heard) {
        final String text = heard == null ? "null" : JSONObject.quote(heard);
        web.postDelayed(new Runnable() {
            @Override
            public void run() {
                web.evaluateJavascript("window.onVoiceResult ? (window.onVoiceResult(" + text + "), 'ok') : 'missing'",
                    new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String r) {
                            Log.i("Navitune", "voice delivered " + text + " -> " + r);
                        }
                    });
            }
        }, 300);
    }

    /** Starts voice search inside the app (the 🎤 button, or the remote's search/mic key). */
    private void startVoiceSearch() {
        web.evaluateJavascript("window.beforeVoice && window.beforeVoice()", null);
        // Preferred: the TV's recognition service, right here (on Android TV it uses the remote's mic).
        // The system voice screen is only a fallback: on some Google TV devices it never returns the text.
        if (SpeechRecognizer.isRecognitionAvailable(this)) {
            if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, VOICE_REQUEST);
                return;
            }
            listen();
            return;
        }
        voiceScreen();
    }

    private void voiceScreen() {
        Intent i = voiceIntent();
        if (i == null) { deliverVoice(null); return; }
        try {
            startActivityForResult(i, VOICE_REQUEST);
        } catch (ActivityNotFoundException e) {
            deliverVoice(null);
        }
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request != VOICE_REQUEST) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) listen();
        else voiceScreen();
    }

    private void listen() {
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) {
                    web.evaluateJavascript("window.onVoiceListening && window.onVoiceListening()", null);
                }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float rms) { }
                @Override public void onBufferReceived(byte[] buffer) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onError(int error) {
                    Log.i("Navitune", "voice error " + error);
                    deliverVoice(null);
                }
                @Override public void onResults(Bundle b) {
                    ArrayList<String> heard = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    Log.i("Navitune", "voice results " + heard);
                    deliverVoice(heard == null || heard.isEmpty() ? null : heard.get(0));
                }
                @Override public void onPartialResults(Bundle b) {
                    ArrayList<String> heard = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (heard != null && !heard.isEmpty()) {
                        web.evaluateJavascript("window.onVoicePartial && window.onVoicePartial(" + JSONObject.quote(heard.get(0)) + ")", null);
                    }
                }
                @Override public void onEvent(int type, Bundle b) { }
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        Log.i("Navitune", "voice listen");
        recognizer.startListening(i);
    }

    /** The search key when nobody handled it: search inside the app instead of the system search. */
    @Override
    public boolean onSearchRequested() {
        if (onSetup) return super.onSearchRequested();
        startVoiceSearch();
        return true;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent ev) {
        // The remote's search / mic key: voice search inside the app (when Android lets the app have it).
        int k = ev.getKeyCode();
        if (!onSetup && (k == KeyEvent.KEYCODE_SEARCH || k == KeyEvent.KEYCODE_VOICE_ASSIST)) {
            if (ev.getAction() == KeyEvent.ACTION_UP) startVoiceSearch();
            return true;
        }
        // Back: the web app decides (closes a dialog, leaves a field or returns to the previous screen);
        // when there is nothing to undo the app goes to the background without stopping the music.
        if (ev.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (ev.getAction() == KeyEvent.ACTION_UP) {
                if (onSetup) {
                    String server = prefs.getString(KEY_SERVER, null);
                    if (server != null) { onSetup = false; web.loadUrl(server); }
                    else moveTaskToBack(true);
                    return true;
                }
                web.evaluateJavascript("(window.goBack ? window.goBack() : null)", new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String r) {
                        if ("true".equals(r)) return;
                        if ("null".equals(r) && web.canGoBack()) web.goBack();
                        else moveTaskToBack(true);
                    }
                });
            }
            return true;
        }
        return super.dispatchKeyEvent(ev);
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    protected void onDestroy() {
        if (recognizer != null) recognizer.destroy();
        if (media != null) media.release();
        web.destroy();
        super.onDestroy();
    }
}
