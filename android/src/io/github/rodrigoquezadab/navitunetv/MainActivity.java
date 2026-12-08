package io.github.rodrigoquezadab.navitunetv;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.speech.RecognizerIntent;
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
        });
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
            return voiceIntent() != null;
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

        /** Keeps the screen on (no screensaver) only while music is playing. */
        @JavascriptInterface
        public void setPlaying(final boolean playing) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (playing) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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
        final String text = heard == null || heard.isEmpty() ? "null" : JSONObject.quote(heard.get(0));
        // Deliver it once this activity is back in front, so the WebView is running again.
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
        Intent i = voiceIntent();
        if (i == null) return;
        web.evaluateJavascript("window.beforeVoice && window.beforeVoice()", null);
        try {
            startActivityForResult(i, VOICE_REQUEST);
        } catch (ActivityNotFoundException e) {
            // no recognizer after all: nothing to do
        }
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
        web.destroy();
        super.onDestroy();
    }
}
