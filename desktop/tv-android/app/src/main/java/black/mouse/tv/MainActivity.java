package black.mouse.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.InputType;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.PointerIcon;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import black.mouse.tv.filter.FilterEngine;
import black.mouse.tv.port.TvPortController;
import black.mouse.tvlink.TvProtocol;
import black.mouse.tvlink.Wire;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;
import org.json.JSONTokener;

/** A one-page browser designed to be controlled entirely with a five-way remote. */
public final class MainActivity extends Activity {
    private final ExecutorService filterLoader = Executors.newSingleThreadExecutor();
    private final AtomicInteger blockedRequests = new AtomicInteger();
    private volatile FilterEngine filters;
    private volatile String documentUrl = "";
    private SharedPreferences preferences;
    private FrameLayout root, content, keyboardLayer, settingsLayer, fullscreenLayer;
    private LinearLayout shell, toolbar, home, keyboardRows;
    private TextView status, homeStatus, homeHint;
    private Button address, pointerButton, settingsButton, homeSearch, retryButton;
    private ProgressBar progress;
    private WebView browser;
    private Pointer pointer;
    private RemoteCursor remoteCursor;
    private boolean remoteConnected;
    private EditText keyboardInput;
    private View keyboardReturnFocus, settingsReturnFocus;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private Bundle pendingWebState;
    private String pendingUrl;
    private String searchEngine = SearchInput.DEFAULT_ENGINE;
    private boolean dark = true, russian, keyboardRussian, homeVisible = true;
    private boolean pointerMode, keyboardVisible, settingsVisible, filterLoading, destroyed;
    private int bg, panel, text, secondary, accent, accentText, border;
    private TvPortController portController;
    private final Handler portMain=new Handler(Looper.getMainLooper());
    private boolean pageFullscreen,mediaDocument,navigationFailed,mediaPollInFlight;
    private String playbackStatus="idle",mediaTitle="",lastPortState="";
    private long mediaPositionMs,mediaDurationMs,navigationEpoch;
    private final Runnable mediaPoll=new Runnable(){@Override public void run(){sampleMedia(null);if(!destroyed)portMain.postDelayed(this,500);}};

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        preferences = getSharedPreferences("mouse-tv", MODE_PRIVATE);
        dark = preferences.getBoolean("dark", true);
        searchEngine = SearchInput.normalizeEngine(preferences.getString("search-engine", SearchInput.DEFAULT_ENGINE));
        russian = getResources().getConfiguration().getLocales().get(0).getLanguage().equals("ru");
        keyboardRussian = preferences.getBoolean("keyboard-russian", russian);
        if (savedInstanceState != null) {
            pendingWebState = savedInstanceState.getBundle("web");
            homeVisible = savedInstanceState.getBoolean("home", true);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        updateColors();
        buildShell();
        portController=new TvPortController(this,new TvPortController.Host(){
            @Override public Map<String,Object> state(){return portState();}
            @Override public void command(Map<String,Object> request,BooleanSupplier valid,Consumer<Map<String,Object>> reply){handlePortCommand(request,valid,reply);}
            @Override public void controlConnection(boolean connected){onRemoteConnection(connected);}
        });
        hideSystemBars();
        pendingUrl = intentUrl(getIntent());
        initializeFilters();
    }

    private String say(String ru, String en) { return russian ? ru : en; }
    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private void updateColors() {
        bg = Color.parseColor(dark ? "#101116" : "#F4F3F7");
        panel = Color.parseColor(dark ? "#20212A" : "#FFFFFF");
        text = Color.parseColor(dark ? "#F6F3FF" : "#17151D");
        secondary = Color.parseColor(dark ? "#B7B3C4" : "#625D70");
        accent = Color.parseColor(dark ? "#C8B8F5" : "#6B48AC");
        accentText = Color.parseColor(dark ? "#20172F" : "#FFFFFF");
        border = Color.parseColor(dark ? "#393642" : "#D7D1E2");
    }

    private void buildShell() {
        root = new FrameLayout(this);
        root.setId(R.id.tv_root);
        root.setBackgroundColor(bg);
        shell = new LinearLayout(this);
        shell.setOrientation(LinearLayout.VERTICAL);
        root.addView(shell, new FrameLayout.LayoutParams(-1, -1));

        toolbar = new LinearLayout(this);
        toolbar.setId(R.id.tv_toolbar);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setPadding(dp(24), dp(12), dp(24), dp(8));
        toolbar.setBackgroundColor(bg);
        Button homeButton = button(say("Дом", "Home"), R.id.tv_home, v -> showHome());
        toolbar.addView(homeButton, cell(dp(78), dp(52)));
        address = button(say("Поиск или адрес сайта", "Search or website address"), R.id.tv_address,
                v -> openKeyboard(homeVisible ? "" : documentUrl));
        address.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        address.setPadding(dp(18), 0, dp(18), 0);
        address.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        LinearLayout.LayoutParams field = cell(0, dp(52)); field.weight = 1;
        toolbar.addView(address, field);
        pointerButton = button(say("↖ Курсор", "↖ Cursor"), R.id.tv_pointer, v -> {
            if (pointerMode) leaveBrowserForToolbar(); else enterPointerMode();
        });
        pointerButton.setTextSize(18);
        toolbar.addView(pointerButton, cell(dp(124), dp(52)));
        settingsButton = button("⋯", R.id.tv_settings, v -> openSettings());
        settingsButton.setContentDescription(say("Настройки", "Settings"));
        settingsButton.setTextSize(29);
        toolbar.addView(settingsButton, cell(dp(60), dp(52)));
        shell.addView(toolbar, new LinearLayout.LayoutParams(-1, dp(76)));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100); progress.setVisibility(View.INVISIBLE);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(accent));
        shell.addView(progress, new LinearLayout.LayoutParams(-1, dp(3)));
        content = new FrameLayout(this);
        shell.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));
        buildHome();
        status = label(say("Загрузка фильтров…", "Loading filters…"), 14, secondary);
        status.setId(R.id.browser_status);
        status.setSingleLine(true);
        status.setEllipsize(TextUtils.TruncateAt.END);
        status.setPadding(dp(30), dp(4), dp(30), dp(8));
        shell.addView(status, new LinearLayout.LayoutParams(-1, dp(31)));
        setContentView(root);
        homeSearch.requestFocus();
    }

    private void buildHome() {
        home = new LinearLayout(this);
        home.setOrientation(LinearLayout.VERTICAL);
        home.setGravity(Gravity.CENTER);
        home.setPadding(dp(36), dp(8), dp(36), dp(12));
        home.setBackgroundColor(bg);
        MouseMark mark = new MouseMark(this);
        mark.setContentDescription("Mouse");
        home.addView(mark, new LinearLayout.LayoutParams(dp(84), dp(75)));
        TextView title = label("Mouse TV", 38, text);
        title.setId(R.id.home_title);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(-2, -2);
        titleParams.topMargin = dp(13);
        home.addView(title, titleParams);
        TextView subtitle = label(say("Большой экран. Твои правила.", "Big screen. Your rules."), 21, secondary);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subtitleParams = new LinearLayout.LayoutParams(-2, -2);
        subtitleParams.topMargin = dp(5); subtitleParams.bottomMargin = dp(20);
        home.addView(subtitle, subtitleParams);
        homeSearch = button(say("Найти фильм или открыть сайт", "Search or open a website"), R.id.home_search,
                v -> openKeyboard(""));
        homeSearch.setNextFocusUpId(R.id.tv_address);
        home.addView(homeSearch, new LinearLayout.LayoutParams(dp(440), dp(60)));
        Button connect=button(say("Подключить телефон", "Connect phone"),R.id.home_connect,v->{if(portController!=null)portController.show();});
        LinearLayout.LayoutParams connectParams=new LinearLayout.LayoutParams(dp(440),dp(52));connectParams.topMargin=dp(8);home.addView(connect,connectParams);
        homeStatus = label("", 15, secondary);
        homeStatus.setId(R.id.home_status);
        homeStatus.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams stateParams = new LinearLayout.LayoutParams(-1, -2);
        stateParams.topMargin = dp(15);
        home.addView(homeStatus, stateParams);
        retryButton = button(say("Повторить", "Retry"), R.id.filter_retry, v -> initializeFilters());
        retryButton.setVisibility(View.GONE);
        home.addView(retryButton, new LinearLayout.LayoutParams(dp(200), dp(48)));
        homeHint = label(say("Стрелки — выбор · OK — открыть · Назад — вернуться", "Arrows to choose · OK to open · Back to return"), 14, secondary);
        homeHint.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hintParams = new LinearLayout.LayoutParams(-1, -2);
        hintParams.topMargin = dp(20);
        home.addView(homeHint, hintParams);
        content.addView(home, new FrameLayout.LayoutParams(-1, -1));
    }

    private void initializeFilters() {
        if (filterLoading || destroyed) return;
        filterLoading = true;
        retryButton.setVisibility(View.GONE);
        homeStatus.setText(say("Подготавливаем защиту сайтов…", "Preparing website protection…"));
        status.setText(homeStatus.getText());
        filterLoader.execute(() -> {
            try {
                FilterEngine loaded = new FilterEngine(getApplicationContext());
                runOnUiThread(() -> {
                    if (destroyed) return;
                    filters = loaded;
                    filterLoading = false;
                    try { createBrowser(); }
                    catch (RuntimeException unavailable) {
                        if (browser != null) {
                            content.removeView(browser);
                            try { browser.destroy(); } catch (RuntimeException ignored) { /* Failed provider. */ }
                            browser = null;
                        }
                        if (pointer != null) { content.removeView(pointer); pointer = null; }
                        filters = null;
                        failInitialization(say("На телевизоре недоступен Android System WebView. Обнови его в магазине приложений.",
                                "Android System WebView is unavailable. Update it in your TV's app store."));
                        return;
                    }
                    refreshProtectionStatus();
                    if (pendingUrl != null) { String url = pendingUrl; pendingUrl = null; navigate(url); }
                    else if (pendingWebState != null && !homeVisible) {
                        if (browser.restoreState(pendingWebState) != null) {
                            home.setVisibility(View.GONE); browser.setVisibility(View.VISIBLE);
                            documentUrl = browser.getUrl() == null ? "" : browser.getUrl();
                            address.setText(documentUrl); browser.requestFocus();
                        } else showHome();
                        pendingWebState = null;
                    }
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (!destroyed) {
                        filterLoading = false;
                        failInitialization(say("Фильтры не загрузились. Нажми «Повторить».", "Filters could not load. Choose Retry."));
                    }
                });
            }
        });
    }

    private void failInitialization(String message) {
        homeStatus.setText(message); status.setText(message);
        retryButton.setVisibility(View.VISIBLE); retryButton.requestFocus();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void createBrowser() {
        if (browser != null) return;
        browser = new RemoteWebView(this);
        browser.setId(R.id.web_content);
        browser.setBackgroundColor(bg);
        browser.setFocusable(true); browser.setFocusableInTouchMode(true);
        browser.setVisibility(View.GONE);
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(120);
        settings.setUserAgentString(settings.getUserAgentString() + " MouseTV/" + BuildConfig.VERSION_NAME);
        if (Build.VERSION.SDK_INT >= 33) settings.setAlgorithmicDarkeningAllowed(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(browser, false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        browser.setWebViewClient(new SiteClient());
        browser.setWebChromeClient(new SiteChrome());
        browser.setDownloadListener((url, agent, disposition, mime, length) -> toast(say(
                "Скачивание файлов пока не входит в Mouse TV", "File downloads are not part of Mouse TV yet")));
        content.addView(browser, 0, new FrameLayout.LayoutParams(-1, -1));
        pointer = new Pointer(this);
        pointer.setId(R.id.pointer_overlay);
        pointer.setVisibility(View.GONE);
        pointer.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        content.addView(pointer, new FrameLayout.LayoutParams(-1, -1));
    }

    private final class SiteClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            try {
                SearchInput.requireWebUrl(url);
                // Do not carry an exempt previous site's policy into a new
                // main-frame request while its UI callbacks are still queued.
                if (request.isForMainFrame()) documentUrl = url;
                return false;
            }
            catch (IllegalArgumentException unsupported) {
                if (request.isForMainFrame()) toast(say("Этот адрес нельзя открыть в браузере", "This address cannot be opened in the browser"));
                return true;
            }
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            FilterEngine engine = filters;
            if (engine == null || request.isForMainFrame()) return null;
            String url = request.getUrl().toString();
            String kind = FilterEngine.inferResourceType(url, request.getRequestHeaders());
            if (engine.shouldBlock(url, documentUrl, kind, false)) {
                blockedRequests.incrementAndGet();
                return new WebResourceResponse("text/plain", "UTF-8", 200, "OK",
                        Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(new byte[0]));
            }
            return null;
        }

        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (homeVisible) return;
            documentUrl = url;
            blockedRequests.set(0);
            address.setText(url);
            progress.setVisibility(pageFullscreen?View.GONE:View.VISIBLE);
            status.setText(say("Загрузка…", "Loading…"));
            playbackStatus="loading";publishPortState();
        }

        @Override public void onPageFinished(WebView view, String url) {
            if (homeVisible) { if ("about:blank".equals(url)) browser.clearHistory(); return; }
            if (!url.equals(view.getUrl())) return;
            progress.setVisibility(pageFullscreen?View.GONE:View.INVISIBLE);
            documentUrl = url;
            address.setText(url);
            FilterEngine engine = filters;
            if (engine != null) {
                String css = engine.cosmeticCss(url);
                // The stylesheet is compiled only from bundled, reviewed lists.
                // JSON escaping prevents its contents becoming JavaScript code.
                String script = "(()=>{let s=document.getElementById('mouse-tv-cosmetic');"
                        + "if(!s){s=document.createElement('style');s.id='mouse-tv-cosmetic';"
                        + "(document.head||document.documentElement).appendChild(s)}"
                        + "s.textContent=" + JSONObject.quote(css) + ";})()";
                view.evaluateJavascript(script, null);
            }
            refreshProtectionStatus();
            CookieManager.getInstance().flush();
            if(!navigationFailed)playbackStatus="opened";publishPortState();sampleMedia(null);
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                progress.setVisibility(View.INVISIBLE);
                status.setText(say("Страница не загрузилась. Проверь интернет или адрес.", "Page could not load. Check the connection or address."));
                navigationFailed=true;playbackStatus="error";publishPortState();
            }
        }

        @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            handler.cancel();
            status.setText(say("Сертификат сайта не прошёл проверку", "The website certificate could not be verified"));
            navigationFailed=true;playbackStatus="error";publishPortState();
        }

        @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
            if (fullscreenView != null) hideFullscreen();
            pointerMode = false;
            content.removeView(browser); browser.destroy(); browser = null;
            content.removeView(pointer); pointer = null;
            documentUrl = ""; homeVisible = true;
            navigationEpoch++;mediaDocument=false;mediaPositionMs=mediaDurationMs=0;playbackStatus="error";setPageFullscreen(false);
            home.setVisibility(View.VISIBLE);
            createBrowser();
            status.setText(say("Страница была закрыта. Открой её снова.", "The page was closed. Open it again."));
            homeSearch.requestFocus();
            publishPortState();
            return true;
        }
    }

    private final class SiteChrome extends WebChromeClient {
        @Override public void onProgressChanged(WebView view, int value) { progress.setProgress(value); }

        @Override public void onPermissionRequest(PermissionRequest request) {
            // This lightweight browser exposes no camera, microphone or location.
            request.deny();
        }

        @Override public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreenView != null) { callback.onCustomViewHidden(); return; }
            closeKeyboard(); closeSettings();
            if (browser.hasPointerCapture()) browser.releasePointerCapture();
            browser.setPointerIcon(PointerIcon.getSystemIcon(MainActivity.this, PointerIcon.TYPE_DEFAULT));
            pointerMode = false; pointer.setVisibility(View.GONE);
            fullscreenView = view; fullscreenCallback = callback;
            fullscreenLayer = new FrameLayout(MainActivity.this);
            fullscreenLayer.setId(R.id.fullscreen_video);
            fullscreenLayer.setBackgroundColor(Color.BLACK);
            fullscreenLayer.addView(view, new FrameLayout.LayoutParams(-1, -1));
            root.addView(fullscreenLayer, new FrameLayout.LayoutParams(-1, -1));
            if(remoteCursor!=null&&remoteCursor.getVisibility()==View.VISIBLE)remoteCursor.bringToFront();
            shell.setVisibility(View.GONE);
            view.setFocusable(true); view.requestFocus();
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            hideSystemBars();
            publishPortState();
        }

        @Override public void onHideCustomView() { hideFullscreen(); }
    }

    private void hideFullscreen() {
        if (fullscreenView == null) return;
        View oldView = fullscreenView;
        WebChromeClient.CustomViewCallback oldCallback = fullscreenCallback;
        fullscreenView = null; fullscreenCallback = null;
        fullscreenLayer.removeView(oldView); root.removeView(fullscreenLayer); fullscreenLayer = null;
        shell.setVisibility(View.VISIBLE);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (oldCallback != null) oldCallback.onCustomViewHidden();
        if (browser != null) browser.requestFocus();
        refreshProtectionStatus();
        publishPortState();
    }

    private boolean hasPointerDevice() {
        for (int id : InputDevice.getDeviceIds()) {
            InputDevice device = InputDevice.getDevice(id);
            if (device != null && (device.supportsSource(InputDevice.SOURCE_MOUSE)
                    || device.supportsSource(InputDevice.SOURCE_MOUSE_RELATIVE)
                    || device.supportsSource(InputDevice.SOURCE_TOUCHPAD))) return true;
        }
        return false;
    }

    private boolean hasRelativePointerDevice() {
        for (int id : InputDevice.getDeviceIds()) {
            InputDevice device = InputDevice.getDevice(id);
            if (device != null && device.supportsSource(InputDevice.SOURCE_MOUSE_RELATIVE)) return true;
        }
        return false;
    }

    private void navigate(String url) {
        if(!prepareNavigation(url))return;
        browser.loadUrl(documentUrl);
    }

    private boolean prepareNavigation(String url) {
        if (filters == null || browser == null) {
            toast(say("Дождись загрузки защиты сайтов", "Wait for website protection to load")); return false;
        }
        try { url = SearchInput.requireWebUrl(url); }
        catch (IllegalArgumentException invalid) { toast(say("Проверь адрес сайта", "Check the website address")); return false; }
        closeKeyboard(); closeSettings();hideFullscreen();setPageFullscreen(false);
        navigationEpoch++;mediaDocument=false;navigationFailed=false;mediaPositionMs=mediaDurationMs=0;mediaTitle="";playbackStatus="loading";
        browser.getSettings().setMediaPlaybackRequiresUserGesture(true);
        homeVisible = false; home.setVisibility(View.GONE);
        browser.setVisibility(View.VISIBLE); browser.onResume();
        documentUrl = url; address.setText(url);
        pointerMode = true; pointer.setVisibility(View.VISIBLE);
        browser.setPointerIcon(PointerIcon.getSystemIcon(this, PointerIcon.TYPE_NULL));
        browser.requestFocus();
        pointer.post(pointer::center);
        if(remoteCursor!=null&&remoteCursor.getVisibility()==View.VISIBLE){pointer.setVisibility(View.GONE);remoteCursor.bringToFront();}
        refreshProtectionStatus();
        publishPortState();
        return true;
    }

    private void showHome() {
        closeKeyboard(); closeSettings(); hideFullscreen();
        navigationEpoch++;setPageFullscreen(false);mediaDocument=false;navigationFailed=false;mediaPositionMs=mediaDurationMs=0;mediaTitle="";playbackStatus="idle";
        pointerMode = false; documentUrl = ""; homeVisible = true;
        if (pointer != null) pointer.setVisibility(View.GONE);
        if (browser != null) {
            if (browser.hasPointerCapture()) browser.releasePointerCapture();
            browser.setPointerIcon(PointerIcon.getSystemIcon(this, PointerIcon.TYPE_DEFAULT));
            browser.stopLoading(); browser.loadUrl("about:blank"); browser.setVisibility(View.GONE); browser.onPause();
        }
        home.setVisibility(View.VISIBLE);
        address.setText(say("Поиск или адрес сайта", "Search or website address"));
        progress.setVisibility(View.INVISIBLE); refreshProtectionStatus(); homeSearch.requestFocus();
        publishPortState();
    }

    private void setPageFullscreen(boolean fullscreen){
        pageFullscreen=fullscreen;toolbar.setVisibility(fullscreen?View.GONE:View.VISIBLE);
        progress.setVisibility(fullscreen?View.GONE:View.INVISIBLE);status.setVisibility(fullscreen?View.GONE:View.VISIBLE);
        hideSystemBars();publishPortState();
    }

    private Map<String,Object> portState(){
        String url=documentUrl;try{if(!url.isEmpty())url=TvProtocol.webUrl(url);}catch(IllegalArgumentException internal){url="";}
        String title=mediaTitle;if(title.isEmpty()&&browser!=null){String actual=browser.getTitle();if(actual!=null)title=actual;}
        // Titles are untrusted page text. Keep valid Unicode, remove controls,
        // and limit bytes without cutting a surrogate pair.
        StringBuilder clean=new StringBuilder();int bytes=0;
        for(int at=0;at<title.length();){int cp=title.codePointAt(at);at+=Character.charCount(cp);if(cp>=0xd800&&cp<=0xdfff)cp=0xfffd;if(Character.isISOControl(cp))cp=32;String next=new String(Character.toChars(cp));int length=Wire.bytes(next).length;if(bytes+length>1024)break;clean.append(next);bytes+=length;}title=clean.toString();
        return Wire.obj("view",homeVisible?"home":mediaDocument?"media":"page","status",playbackStatus,
                "url",homeVisible?"":url,"title",homeVisible?"":title,"fullscreen",pageFullscreen||fullscreenView!=null,
                "positionMs",mediaPositionMs,"durationMs",mediaDurationMs);
    }

    private void publishPortState(){
        if(portController==null||destroyed)return;Map<String,Object> snapshot=portState();String encoded=Wire.json(snapshot);
        if(!encoded.equals(lastPortState)){lastPortState=encoded;portController.publishState(snapshot);}
    }

    private void handlePortCommand(Map<String,Object> command,BooleanSupplier valid,Consumer<Map<String,Object>> reply){
        handlePortCommand(command,valid,reply,SystemClock.uptimeMillis()+8000);
    }
    private void handlePortCommand(Map<String,Object> command,BooleanSupplier valid,Consumer<Map<String,Object>> reply,long deadline){
        if(!valid.getAsBoolean()||destroyed){reply.accept(Wire.obj("status","error","code","controller-disconnected","state",portState()));return;}
        String action=(String)command.get("action");
        if(filters==null||browser==null){
            if((action.equals("openUrl")||action.equals("loadMedia"))&&SystemClock.uptimeMillis()<deadline){portMain.postDelayed(()->handlePortCommand(command,valid,reply,deadline),150);return;}
            reply.accept(Wire.obj("status","error","code","browser-loading","state",portState()));return;
        }
        try {
            if(action.equals("openUrl")){navigate(TvProtocol.webUrl((String)command.get("url")));setPageFullscreen((Boolean)command.get("fullscreen"));reply.accept(Wire.obj("status","accepted","state",portState()));return;}
            if(action.equals("loadMedia")){openMedia(TvProtocol.webUrl((String)command.get("url")),(String)command.getOrDefault("mime",""),(String)command.getOrDefault("title",""));reply.accept(Wire.obj("status","accepted","state",portState()));return;}
            if(action.equals("key")){
                String key=(String)command.get("key");
                if(!key.equals("home")&&!key.equals("back")&&remoteCursor!=null)remoteCursor.setVisibility(View.GONE);
                if(key.equals("home"))showHome();
                else if(key.equals("back")){if(!homeVisible||keyboardVisible||settingsVisible||fullscreenView!=null)onBackPressed();}
                else {int code=key.equals("up")?KeyEvent.KEYCODE_DPAD_UP:key.equals("down")?KeyEvent.KEYCODE_DPAD_DOWN:key.equals("left")?KeyEvent.KEYCODE_DPAD_LEFT:key.equals("right")?KeyEvent.KEYCODE_DPAD_RIGHT:KeyEvent.KEYCODE_DPAD_CENTER;long now=SystemClock.uptimeMillis();dispatchKeyEvent(new KeyEvent(now,now,KeyEvent.ACTION_DOWN,code,0));dispatchKeyEvent(new KeyEvent(now,SystemClock.uptimeMillis(),KeyEvent.ACTION_UP,code,0));}
                publishPortState();reply.accept(Wire.obj("status","executed","state",portState()));return;
            }
            if(action.equals("pointer")){
                handleRemotePointer(command);
                reply.accept(Wire.obj("status","executed","state",portState()));return;
            }
            if(action.equals("media")){remoteMedia((String)command.get("operation"),valid,reply);return;}
            reply.accept(Wire.obj("status","error","code","unsupported-command","state",portState()));
        }catch(RuntimeException invalid){reply.accept(Wire.obj("status","error","code","command-failed","state",portState()));}
    }

    /** Phone cursor is confined to this Activity; no system input permission is used. */
    private void onRemoteConnection(boolean connected){
        remoteConnected=connected;
        if(!connected){if(remoteCursor!=null)remoteCursor.setVisibility(View.GONE);return;}
        if(remoteCursor==null){
            remoteCursor=new RemoteCursor(this);remoteCursor.setId(R.id.remote_pointer_overlay);
            root.addView(remoteCursor,new FrameLayout.LayoutParams(-1,-1));
        }
        remoteCursor.show();if(remoteCursor.getWidth()>0&&remoteCursor.getHeight()>0)remoteCursor.center();
    }

    private void handleRemotePointer(Map<String,Object> command){
        if(!remoteConnected||remoteCursor==null)throw new IllegalStateException("No authorized remote");
        remoteCursor.show();String operation=(String)command.get("operation");
        if(operation.equals("move"))remoteCursor.move(((Number)command.get("dx")).intValue(),((Number)command.get("dy")).intValue());
        else if(operation.equals("click"))remoteCursor.click();
        else if(operation.equals("scroll"))remoteCursor.scroll(((Number)command.get("dx")).intValue(),((Number)command.get("dy")).intValue());
    }

    private void openMedia(String url,String mime,String title){
        if(!prepareNavigation(url))throw new IllegalStateException("Browser unavailable");
        mediaDocument=true;mediaTitle=title;setPageFullscreen(true);
        browser.getSettings().setMediaPlaybackRequiresUserGesture(false);
        String source="<source src=\""+html(url)+"\""+(mime.isEmpty()?"":" type=\""+html(mime)+"\"")+">";
        String page="<!doctype html><html><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>"+html(title.isEmpty()?"Mouse TV":title)+"</title>"
                +"<style>html,body{margin:0;width:100%;height:100%;background:#000}video{display:block;width:100%;height:100%;object-fit:contain}</style></head>"
                +"<body><video id=\"mouse-tv-player\" controls autoplay playsinline>"+source+"</video></body></html>";
        browser.loadDataWithBaseURL(url,page,"text/html","UTF-8",null);publishPortState();
    }

    private static String html(String value){return value.replace("&","&amp;").replace("\"","&quot;").replace("<","&lt;").replace(">","&gt;").replace("'","&#39;");}

    private void sampleMedia(Consumer<Boolean> finished){
        if(destroyed||browser==null||homeVisible){if(finished!=null)finished.accept(false);return;}
        if(mediaPollInFlight){if(finished!=null)portMain.postDelayed(()->sampleMedia(finished),100);return;}
        mediaPollInFlight=true;final long epoch=navigationEpoch;final WebView source=browser;
        String script="(()=>{const v=[...document.querySelectorAll('video,audio')].find(v=>!v.paused)||document.querySelector('video,audio');"
                +"return v?JSON.stringify({paused:v.paused,ended:v.ended,error:!!v.error,ready:v.readyState,position:Math.max(0,Math.floor((v.currentTime||0)*1000)),duration:Number.isFinite(v.duration)?Math.max(0,Math.floor(v.duration*1000)):0}):null})()";
        try{source.evaluateJavascript(script,raw->{
            mediaPollInFlight=false;if(destroyed||source!=browser||epoch!=navigationEpoch){if(finished!=null)finished.accept(false);return;}
            boolean found=false;
            try{Object decoded=new JSONTokener(raw).nextValue();if(decoded instanceof String){JSONObject value=new JSONObject((String)decoded);found=true;
                mediaPositionMs=Math.max(0,value.optLong("position",0));mediaDurationMs=Math.max(0,value.optLong("duration",0));
                if(value.optBoolean("error")){playbackStatus="error";if(mediaDocument&&!navigationFailed){navigationFailed=true;setPageFullscreen(false);status.setText(say("Не удалось воспроизвести видео. Проверь ссылку или формат.","Video could not play. Check the media URL or format."));}}
                else if(value.optBoolean("ended"))playbackStatus="ended";
                else if(value.optInt("ready",0)<2)playbackStatus="loading";
                else playbackStatus=value.optBoolean("paused")?"paused":"playing";
                if("playing".equals(playbackStatus))getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else if(fullscreenView==null)getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }}catch(Exception ignored){/* No inspectable player in this document. */}
            publishPortState();if(finished!=null)finished.accept(found);
        });}catch(RuntimeException gone){mediaPollInFlight=false;if(finished!=null)finished.accept(false);}
    }

    private void remoteMedia(String operation,BooleanSupplier valid,Consumer<Map<String,Object>> reply){
        if(homeVisible||browser==null){reply.accept(Wire.obj("status","error","code","player-unavailable","state",portState()));return;}
        final long epoch=navigationEpoch;final WebView source=browser;
        String action=operation.equals("play")?"'play'":operation.equals("pause")?"'pause'":"(v.paused?'play':'pause')";
        source.evaluateJavascript("(()=>{const v=[...document.querySelectorAll('video,audio')].find(v=>!v.paused)||document.querySelector('video,audio');if(!v)return null;const action="+action+";if(action==='play')v.play().catch(()=>{});else v.pause();return action})()",raw->{
            if(!valid.getAsBoolean()||destroyed||epoch!=navigationEpoch){reply.accept(Wire.obj("status","error","code","controller-disconnected","state",portState()));return;}
            String expected="\"play\"".equals(raw)?"playing":"\"pause\"".equals(raw)?"paused":"";
            if(expected.isEmpty()){reply.accept(Wire.obj("status","error","code","player-unavailable","state",portState()));return;}
            portMain.postDelayed(()->sampleMedia(found->{boolean success=found&&expected.equals(playbackStatus)&&valid.getAsBoolean();reply.accept(success?Wire.obj("status","executed","state",portState()):Wire.obj("status","error","code","playback-not-ready","state",portState()));}),250);
        });
    }

    private void refreshProtectionStatus() {
        FilterEngine engine = filters;
        if (engine == null) return;
        String protection = engine.isEnabled()
                ? (engine.isSiteExempt(documentUrl) ? say("Защита для сайта отключена", "Protection off for this site")
                    : say("Защита включена", "Protection on"))
                : say("Защита отключена", "Protection off");
        homeStatus.setText(protection + " · Android TV / Google TV");
        String controls = pointerMode
                ? (hasPointerDevice() ? say("Аэропульт / мышь — движение · OK — клик · Назад — панель", "Air mouse / mouse moves · OK clicks · Back opens toolbar")
                  : say("Движение в воздухе: нужен аэропульт · Стрелки — запасной вариант · OK — клик", "Air movement needs an air-mouse remote · Arrows are a fallback · OK clicks"))
                : say("Назад — панель / предыдущая страница", "Back opens toolbar / previous page");
        status.setText(homeVisible ? protection : protection + " · " + controls);
        pointerButton.setText(pointerMode ? say("↖ Курсор ✓", "↖ Cursor ✓") : say("↖ Курсор", "↖ Cursor"));
        pointerButton.setSelected(pointerMode);
    }

    private void enterPointerMode() {
        if (homeVisible || browser == null) { openKeyboard(""); return; }
        closeKeyboard(); closeSettings();
        pointerMode = true; pointer.setVisibility(View.VISIBLE);
        browser.setPointerIcon(PointerIcon.getSystemIcon(this, PointerIcon.TYPE_NULL));
        browser.requestFocus(); pointer.center();
        if (hasRelativePointerDevice()) browser.requestPointerCapture();
        refreshProtectionStatus();
    }

    private void leaveBrowserForToolbar() {
        pointerMode = false;
        if (browser != null) {
            if (browser.hasPointerCapture()) browser.releasePointerCapture();
            browser.setPointerIcon(PointerIcon.getSystemIcon(this, PointerIcon.TYPE_DEFAULT));
        }
        if (pointer != null) pointer.setVisibility(View.GONE);
        address.requestFocus(); refreshProtectionStatus();
    }

    private void openKeyboard(String initial) {
        if (filters == null || browser == null) {
            toast(say("Сначала дождись загрузки защиты сайтов", "Wait for website protection to load first")); return;
        }
        if (keyboardVisible) return;
        closeSettings();
        keyboardReturnFocus = getCurrentFocus();
        keyboardVisible = true;
        if (browser.hasPointerCapture()) browser.releasePointerCapture();
        if (pointer != null) pointer.setVisibility(View.GONE);
        shell.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        keyboardLayer = new FrameLayout(this);
        keyboardLayer.setBackgroundColor(0xCC000000);
        LinearLayout sheet = new LinearLayout(this);
        sheet.setId(R.id.keyboard_panel);
        sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setPadding(dp(26), dp(12), dp(26), dp(14));
        sheet.setBackgroundColor(panel);
        TextView title = label(say("Что ищем?", "What are you looking for?") + " · " + SearchInput.engine(searchEngine).label(russian), 23, text);
        sheet.addView(title, new LinearLayout.LayoutParams(-1, -2));
        keyboardInput = new EditText(this);
        keyboardInput.setId(R.id.keyboard_input);
        keyboardInput.setSingleLine(true);
        keyboardInput.setTextColor(text); keyboardInput.setHintTextColor(secondary);
        keyboardInput.setTextSize(22); keyboardInput.setPadding(dp(12), 0, dp(12), 0);
        keyboardInput.setHint(say("Название фильма или адрес сайта", "Movie title or website address"));
        keyboardInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        keyboardInput.setShowSoftInputOnFocus(false);
        keyboardInput.setText(initial); keyboardInput.setSelection(initial.length());
        keyboardInput.setBackground(buttonBackground());
        keyboardInput.setSelectAllOnFocus(false);
        keyboardInput.setContentDescription(say("Поисковый запрос или адрес", "Search query or address"));
        LinearLayout.LayoutParams inputParams = new LinearLayout.LayoutParams(-1, dp(52));
        inputParams.topMargin = dp(10); inputParams.bottomMargin = dp(8);
        sheet.addView(keyboardInput, inputParams);
        keyboardRows = new LinearLayout(this); keyboardRows.setOrientation(LinearLayout.VERTICAL);
        sheet.addView(keyboardRows, new LinearLayout.LayoutParams(-1, -2));
        buildKeyboardKeys();
        FrameLayout.LayoutParams sheetParams = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        keyboardLayer.addView(sheet, sheetParams);
        root.addView(keyboardLayer, new FrameLayout.LayoutParams(-1, -1));
        if(remoteCursor!=null&&remoteCursor.getVisibility()==View.VISIBLE)remoteCursor.bringToFront();
        findViewById(R.id.keyboard_submit).setNextFocusDownId(R.id.keyboard_input);
        focusFirstKey();
    }

    private void buildKeyboardKeys() {
        keyboardRows.removeAllViews();
        List<List<Button>> rows = new ArrayList<>();
        String[] letters = keyboardRussian
                ? new String[]{"1234567890", "йцукенгшщзхъ", "фывапролджэ", "ячсмитьбюё"}
                : new String[]{"1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"};
        for (String line : letters) {
            LinearLayout row = new LinearLayout(this);
            List<Button> keys = new ArrayList<>();
            for (int i = 0; i < line.length(); i++) {
                String character = line.substring(i, i + 1);
                Button key = button(character, View.generateViewId(), v -> insertText(character));
                key.setTag("key:" + character);
                key.setContentDescription("key " + character);
                key.setTextSize(21);
                LinearLayout.LayoutParams kp = cell(0, dp(42)); kp.weight = 1;
                row.addView(key, kp); keys.add(key);
            }
            keyboardRows.addView(row, new LinearLayout.LayoutParams(-1, dp(47)));
            rows.add(keys);
        }
        LinearLayout symbols = new LinearLayout(this);
        List<Button> symbolKeys = new ArrayList<>();
        String[] values = {".", "/", ":", "-", "_", "?", "&", "=", ".com", ".ru"};
        for (String character : values) {
            Button key = button(character, View.generateViewId(), v -> insertText(character));
            key.setContentDescription("key " + character); key.setTextSize(18);
            LinearLayout.LayoutParams kp = cell(0, dp(42)); kp.weight = 1;
            symbols.addView(key, kp); symbolKeys.add(key);
        }
        keyboardRows.addView(symbols, new LinearLayout.LayoutParams(-1, dp(47)));
        rows.add(symbolKeys);
        LinearLayout actions = new LinearLayout(this);
        List<Button> actionKeys = new ArrayList<>();
        Button language = button(keyboardRussian ? "RU → EN" : "EN → RU", R.id.keyboard_language, v -> {
            keyboardRussian = !keyboardRussian;
            preferences.edit().putBoolean("keyboard-russian", keyboardRussian).apply();
            buildKeyboardKeys(); findViewById(R.id.keyboard_language).requestFocus();
        });
        Button space = button(say("Пробел", "Space"), R.id.keyboard_space, v -> insertText(" "));
        Button delete = button("⌫", R.id.keyboard_delete, v -> deleteText());
        delete.setContentDescription(say("Удалить символ", "Delete character"));
        Button clear = button(say("Очистить", "Clear"), R.id.keyboard_clear, v -> keyboardInput.setText(""));
        Button submit = button(say("Найти", "Go"), R.id.keyboard_submit, v -> submitSearch());
        Button close = button(say("Закрыть", "Close"), R.id.keyboard_close, v -> closeKeyboard());
        for (Button action : new Button[]{language, space, delete, clear, submit, close}) {
            action.setTextSize(18);
            LinearLayout.LayoutParams kp = cell(0, dp(49)); kp.weight = action == space ? 1.5f : 1;
            actions.addView(action, kp); actionKeys.add(action);
        }
        keyboardRows.addView(actions, new LinearLayout.LayoutParams(-1, dp(55)));
        rows.add(actionKeys);
        // Explicit neighbours keep focus inside this modal keyboard on every TV.
        for (int y = 0; y < rows.size(); y++) {
            List<Button> row = rows.get(y);
            for (int x = 0; x < row.size(); x++) {
                Button key = row.get(x);
                key.setNextFocusLeftId(row.get(Math.max(0, x - 1)).getId());
                key.setNextFocusRightId(row.get(Math.min(row.size() - 1, x + 1)).getId());
                key.setNextFocusUpId(y == 0 ? R.id.keyboard_input : nearest(rows.get(y - 1), x, row.size()).getId());
                key.setNextFocusDownId(y == rows.size() - 1 ? R.id.keyboard_input : nearest(rows.get(y + 1), x, row.size()).getId());
            }
        }
        keyboardInput.setNextFocusDownId(rows.get(0).get(0).getId());
        keyboardInput.setNextFocusUpId(R.id.keyboard_submit);
    }

    private Button nearest(List<Button> row, int position, int total) {
        int index = Math.min(row.size() - 1, (int) ((position + 0.5f) * row.size() / total));
        return row.get(index);
    }

    private void focusFirstKey() {
        if (keyboardRows.getChildCount() > 0) ((ViewGroup) keyboardRows.getChildAt(0)).getChildAt(0).requestFocus();
    }

    private void insertText(String value) {
        int start = Math.max(0, keyboardInput.getSelectionStart());
        int end = Math.max(start, keyboardInput.getSelectionEnd());
        if (keyboardInput.length() - (end - start) + value.length() > 4096) return;
        keyboardInput.getText().replace(start, end, value);
    }

    private void deleteText() {
        int start = Math.max(0, keyboardInput.getSelectionStart());
        int end = Math.max(start, keyboardInput.getSelectionEnd());
        if (start != end) keyboardInput.getText().delete(start, end);
        else if (start > 0) keyboardInput.getText().delete(keyboardInput.getText().toString().offsetByCodePoints(start, -1), start);
    }

    private void submitSearch() {
        try {
            String url = SearchInput.resolve(keyboardInput.getText().toString(), searchEngine);
            if (!url.isEmpty()) navigate(url);
        } catch (IllegalArgumentException invalid) {
            toast(say("Введи название или адрес HTTP / HTTPS", "Enter a search or HTTP / HTTPS address"));
        }
    }

    private void closeKeyboard() {
        if (!keyboardVisible) return;
        keyboardVisible = false;
        root.removeView(keyboardLayer); keyboardLayer = null; keyboardInput = null;
        shell.setDescendantFocusability(ViewGroup.FOCUS_AFTER_DESCENDANTS);
        if (keyboardReturnFocus != null && keyboardReturnFocus.isAttachedToWindow()) keyboardReturnFocus.requestFocus();
        else if (homeVisible) homeSearch.requestFocus(); else address.requestFocus();
        keyboardReturnFocus = null;
        if (pointer != null) pointer.setVisibility(pointerMode && !homeVisible && browser.hasFocus() && (remoteCursor==null||remoteCursor.getVisibility()!=View.VISIBLE) ? View.VISIBLE : View.GONE);
    }

    private void openSettings() {
        if (settingsVisible) return;
        closeKeyboard();
        settingsReturnFocus = getCurrentFocus(); settingsVisible = true;
        if (browser != null && browser.hasPointerCapture()) browser.releasePointerCapture();
        if (pointer != null) pointer.setVisibility(View.GONE);
        shell.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        settingsLayer = new FrameLayout(this); settingsLayer.setBackgroundColor(0xCC000000);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(false); scroll.setFocusable(false);
        LinearLayout sheet = new LinearLayout(this);
        sheet.setId(R.id.settings_panel);
        sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setPadding(dp(22), dp(20), dp(22), dp(20)); sheet.setBackgroundColor(panel);
        TextView title = label(say("Настройки", "Settings"), 26, text);
        sheet.addView(title, new LinearLayout.LayoutParams(-1, dp(42)));
        Button theme = button(dark ? say("Тема: тёмная → светлая", "Theme: dark → light")
                : say("Тема: светлая → тёмная", "Theme: light → dark"), R.id.theme_toggle, v -> toggleTheme());
        addSetting(sheet, theme);
        addSearchEngineSetting(sheet);
        FilterEngine engine = filters;
        Button enabled = button(engine != null && engine.isEnabled() ? say("Защита: включена", "Protection: on")
                : say("Защита: отключена", "Protection: off"), R.id.filter_toggle, v -> {
            if (filters == null) return;
            filters.setEnabled(!filters.isEnabled()); refreshSettings(R.id.filter_toggle); reloadAfterPolicyChange();
        });
        enabled.setEnabled(engine != null); addSetting(sheet, enabled);
        Button site = button(engine != null && engine.isSiteExempt(documentUrl)
                ? say("Включить защиту для сайта", "Enable protection for this site")
                : say("Отключить защиту для сайта", "Disable protection for this site"), R.id.site_filter_toggle, v -> {
            if (filters == null || homeVisible) return;
            filters.setSiteExempt(documentUrl, !filters.isSiteExempt(documentUrl));
            refreshSettings(R.id.site_filter_toggle); reloadAfterPolicyChange();
        });
        site.setEnabled(engine != null && !homeVisible); addSetting(sheet, site);
        Button reload = button(say("Обновить страницу", "Reload page"), R.id.reload_page, v -> {
            closeSettings(); if (browser != null && !homeVisible) { browser.reload(); browser.requestFocus(); }
        });
        reload.setEnabled(!homeVisible); addSetting(sheet, reload);
        addSetting(sheet,button(say("Подключение и пульты", "Connection and remotes"),R.id.settings_connect,v->{closeSettings();if(portController!=null)portController.show();}));
        TextView explanation = label(say("Фильтры блокируют известные рекламные и следящие запросы. Реклама внутри самого видеопотока может остаться.",
                "Filters block known advertising and tracking requests. Ads embedded in the video stream may remain."), 14, secondary);
        explanation.setPadding(dp(4), dp(10), dp(4), dp(10));
        sheet.addView(explanation, new LinearLayout.LayoutParams(-1, -2));
        TextView version = label("Mouse TV " + BuildConfig.VERSION_NAME + " · Android System WebView", 13, secondary);
        version.setPadding(dp(4), 0, dp(4), dp(10));
        sheet.addView(version, new LinearLayout.LayoutParams(-1, -2));
        Button close = button(say("Готово", "Done"), R.id.settings_close, v -> closeSettings());
        addSetting(sheet, close);
        scroll.addView(sheet, new ScrollView.LayoutParams(-1, -2));
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(dp(470), -2, Gravity.CENTER);
        params.topMargin = dp(20); params.bottomMargin = dp(20);
        settingsLayer.addView(scroll, params);
        root.addView(settingsLayer, new FrameLayout.LayoutParams(-1, -1));
        if(remoteCursor!=null&&remoteCursor.getVisibility()==View.VISIBLE)remoteCursor.bringToFront();
        theme.requestFocus();
    }

    private void addSetting(LinearLayout parent, Button button) {
        button.setTextSize(19); button.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        button.setPadding(dp(16), 0, dp(16), 0);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, dp(49));
        params.topMargin = dp(7); parent.addView(button, params);
    }

    private String searchEngineLabel() {
        return say("Поисковик: ", "Search engine: ") + SearchInput.engine(searchEngine).label(russian);
    }

    private void addSearchEngineSetting(LinearLayout sheet) {
        Button choice = button(searchEngineLabel(), R.id.search_engine, null);
        choice.setNextFocusUpId(R.id.theme_toggle);
        choice.setNextFocusDownId(R.id.filter_toggle);
        addSetting(sheet, choice);
        LinearLayout options = new LinearLayout(this);
        options.setOrientation(LinearLayout.VERTICAL);
        options.setPadding(dp(12), 0, 0, dp(7));
        options.setVisibility(View.GONE);
        sheet.addView(options, new LinearLayout.LayoutParams(-1, -2));
        choice.setOnClickListener(v -> {
            if (options.getVisibility() == View.VISIBLE) {
                options.setVisibility(View.GONE); choice.setNextFocusDownId(R.id.filter_toggle); return;
            }
            options.removeAllViews();
            List<Button> rows = new ArrayList<>();
            Button selected = null;
            for (SearchInput.Engine engine : SearchInput.engines()) {
                boolean current = engine.id.equals(searchEngine);
                Button row = button((current ? "✓ " : "") + engine.label(russian), View.generateViewId(), item -> {
                    searchEngine = engine.id;
                    preferences.edit().putString("search-engine", searchEngine).apply();
                    choice.setText(searchEngineLabel()); options.setVisibility(View.GONE);
                    choice.setNextFocusDownId(R.id.filter_toggle); choice.requestFocus();
                });
                row.setTag("search-engine:" + engine.id);
                row.setContentDescription(engine.label(russian) + (current ? say(", выбран", ", selected") : ""));
                addSetting(options, row); rows.add(row);
                if (current) selected = row;
            }
            for (int i = 0; i < rows.size(); i++) {
                Button row = rows.get(i);
                row.setNextFocusUpId(i == 0 ? R.id.search_engine : rows.get(i - 1).getId());
                row.setNextFocusDownId(i == rows.size() - 1 ? R.id.filter_toggle : rows.get(i + 1).getId());
            }
            choice.setNextFocusDownId(rows.get(0).getId()); options.setVisibility(View.VISIBLE);
            (selected == null ? rows.get(0) : selected).requestFocus();
        });
    }

    private void refreshSettings(int focusId) {
        closeSettings(); openSettings(); View focus = findViewById(focusId);
        if (focus != null) focus.requestFocus();
        refreshProtectionStatus();
    }

    private void reloadAfterPolicyChange() {
        if (!homeVisible && browser != null) {
            // Reload removes any earlier cosmetic stylesheet and applies the new
            // policy to fresh requests; toggling does not silently retain hiding.
            browser.reload();
        }
        refreshProtectionStatus();
    }

    private void closeSettings() {
        if (!settingsVisible) return;
        settingsVisible = false; root.removeView(settingsLayer); settingsLayer = null;
        shell.setDescendantFocusability(ViewGroup.FOCUS_AFTER_DESCENDANTS);
        if (settingsReturnFocus != null && settingsReturnFocus.isAttachedToWindow()) settingsReturnFocus.requestFocus();
        else settingsButton.requestFocus();
        settingsReturnFocus = null;
        if (pointer != null) pointer.setVisibility(pointerMode && !homeVisible && browser.hasFocus() && (remoteCursor==null||remoteCursor.getVisibility()!=View.VISIBLE) ? View.VISIBLE : View.GONE);
    }

    private void toggleTheme() {
        dark = !dark; preferences.edit().putBoolean("dark", dark).apply(); updateColors();
        root.setBackgroundColor(bg); toolbar.setBackgroundColor(bg); home.setBackgroundColor(bg);
        restyle(shell);
        if (browser != null) browser.setBackgroundColor(bg);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(accent));
        refreshSettings(R.id.theme_toggle);
    }

    private void restyle(View view) {
        if (view instanceof Button) {
            Button button = (Button) view; button.setTextColor(button.hasFocus() ? accentText : text);
            button.setBackground(buttonBackground());
        } else if (view instanceof TextView) {
            ((TextView) view).setTextColor(view.getId() == R.id.home_title ? text : secondary);
        }
        if (view instanceof MouseMark) view.invalidate();
        if (view instanceof ViewGroup && !(view instanceof WebView)) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) restyle(group.getChildAt(i));
        }
    }

    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_BACK) {
            if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) onBackPressed();
            return true;
        }
        if (keyboardVisible && event.getAction() == KeyEvent.ACTION_DOWN) {
            // Physical keyboards work without requiring an Android IME. Keep
            // native D-pad controls and Enter independent of text entry.
            if (code == KeyEvent.KEYCODE_DEL) { deleteText(); return true; }
            if (code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_NUMPAD_ENTER) { submitSearch(); return true; }
            if (!event.isCtrlPressed() && !event.isAltPressed()) {
                int character = event.getUnicodeChar();
                if (character >= 32 && !Character.isISOControl(character)) {
                    insertText(new String(Character.toChars(character))); return true;
                }
            }
        }
        if (fullscreenView != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                    || code == KeyEvent.KEYCODE_MEDIA_PLAY || code == KeyEvent.KEYCODE_MEDIA_PAUSE)) {
                mediaAction(code); return true;
            }
            return super.dispatchKeyEvent(event);
        }
        if (!keyboardVisible && !settingsVisible && !homeVisible && browser != null) {
            if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || code == KeyEvent.KEYCODE_MEDIA_PLAY || code == KeyEvent.KEYCODE_MEDIA_PAUSE) {
                if (event.getAction() == KeyEvent.ACTION_DOWN) mediaAction(code); return true;
            }
            if (code == KeyEvent.KEYCODE_SEARCH && event.getAction() == KeyEvent.ACTION_DOWN) { openKeyboard(documentUrl); return true; }
            if (pointerMode && browser.hasFocus()) {
                if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_DPAD_RIGHT
                        || code == KeyEvent.KEYCODE_DPAD_UP || code == KeyEvent.KEYCODE_DPAD_DOWN) {
                    if(remoteCursor!=null)remoteCursor.setVisibility(View.GONE);
                    if (event.getAction() == KeyEvent.ACTION_DOWN) pointer.move(code, event.getRepeatCount());
                    return true;
                }
                if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_NUMPAD_ENTER) {
                    if(remoteCursor!=null)remoteCursor.setVisibility(View.GONE);
                    if (event.getAction() == KeyEvent.ACTION_UP) pointer.click();
                    return true;
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void mediaAction(int keyCode) {
        if (browser == null) return;
        String action = keyCode == KeyEvent.KEYCODE_MEDIA_PLAY ? "v.play().catch(()=>{})"
                : keyCode == KeyEvent.KEYCODE_MEDIA_PAUSE ? "v.pause()" : "v.paused?v.play().catch(()=>{}):v.pause()";
        browser.evaluateJavascript("(()=>{const v=[...document.querySelectorAll('video,audio')].find(v=>!v.paused)||document.querySelector('video,audio');if(v){" + action + "}})()", null);
    }

    @Override public void onBackPressed() {
        if (fullscreenView != null) { hideFullscreen(); return; }
        if (keyboardVisible) { closeKeyboard(); return; }
        if (settingsVisible) { closeSettings(); return; }
        if (pageFullscreen) { setPageFullscreen(false);leaveBrowserForToolbar();return; }
        if (!homeVisible && browser != null) {
            if (browser.hasFocus() || pointerMode) { leaveBrowserForToolbar(); return; }
            if (browser.canGoBack()) {
                documentUrl = "";
                browser.goBack(); pointerMode = true; pointer.setVisibility(View.VISIBLE); browser.requestFocus();
                refreshProtectionStatus(); return;
            }
            showHome(); return;
        }
        finish();
    }

    private String intentUrl(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData() == null) return null;
        try { return SearchInput.requireWebUrl(intent.getData().toString()); }
        catch (IllegalArgumentException invalid) { return null; }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent); setIntent(intent);
        String url = intentUrl(intent);
        if (url != null) { if (filters == null || browser == null) pendingUrl = url; else navigate(url); }
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out); out.putBoolean("home", homeVisible);
        if (browser != null && !homeVisible) { Bundle state = new Bundle(); browser.saveState(state); out.putBundle("web", state); }
    }

    @Override protected void onPause() {
        portMain.removeCallbacks(mediaPoll);
        if (browser != null) { browser.onPause(); CookieManager.getInstance().flush(); }
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume(); hideSystemBars(); if (browser != null && !homeVisible) browser.onResume();
        portMain.removeCallbacks(mediaPoll);portMain.post(mediaPoll);
    }

    @Override protected void onStart(){super.onStart();if(portController!=null)portController.start();}
    @Override protected void onStop(){if(portController!=null)portController.stop();super.onStop();}

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused); if (focused) hideSystemBars();
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration); hideSystemBars();
    }

    @Override protected void onDestroy() {
        destroyed = true; filterLoader.shutdownNow();
        portMain.removeCallbacksAndMessages(null);if(portController!=null)portController.close();
        if (fullscreenView != null) hideFullscreen();
        if (browser != null) { content.removeView(browser); browser.destroy(); browser = null; }
        filters = null;
        super.onDestroy();
    }

    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            // PhoneWindow.getInsetsController dereferences its decor on API31.
            // getDecorView creates it; before attachment its controller may
            // still be null, so onResume/window-focus repeat this operation.
            WindowInsetsController controller = getWindow().getDecorView().getWindowInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    private Button button(String title, int id, View.OnClickListener listener) {
        Button button = new Button(this);
        button.setId(id); button.setText(title); button.setAllCaps(false);
        button.setTextSize(19); button.setTextColor(text); button.setSingleLine(true);
        button.setEllipsize(TextUtils.TruncateAt.END);
        button.setGravity(Gravity.CENTER);
        button.setPadding(dp(8), 0, dp(8), 0);
        button.setMinWidth(0); button.setMinimumWidth(0); button.setMinHeight(0); button.setMinimumHeight(0);
        button.setFocusable(true); button.setFocusableInTouchMode(true);
        // Keep explicit TV/keyboard focus, while a first pointer tap still clicks.
        // View otherwise consumes ACTION_UP only to focus a touch-focusable Button.
        // Returning false preserves the framework's click, cancel and long-press handling.
        button.setOnTouchListener((view, event) -> {
            if (event.getActionMasked() == MotionEvent.ACTION_DOWN && view.isEnabled()) view.requestFocus();
            return false;
        });
        button.setBackground(buttonBackground());
        button.setOnFocusChangeListener((view, focused) -> {
            button.setTextColor(focused ? accentText : text);
            button.setElevation(focused ? dp(5) : 0);
        });
        button.setOnClickListener(listener);
        return button;
    }

    private StateListDrawable buttonBackground() {
        StateListDrawable drawable = new StateListDrawable();
        drawable.addState(new int[]{android.R.attr.state_focused}, rounded(accent, accent, 2));
        drawable.addState(new int[]{android.R.attr.state_pressed}, rounded(accent, accent, 2));
        drawable.addState(new int[]{-android.R.attr.state_enabled}, rounded(panel, panel, 1));
        drawable.addState(new int[]{}, rounded(panel, border, 1));
        return drawable;
    }

    private GradientDrawable rounded(int fill, int stroke, int width) {
        GradientDrawable shape = new GradientDrawable(); shape.setColor(fill);
        shape.setCornerRadius(dp(12)); shape.setStroke(dp(width), stroke); return shape;
    }

    private TextView label(String value, float size, int color) {
        TextView label = new TextView(this); label.setText(value); label.setTextSize(size); label.setTextColor(color);
        label.setIncludeFontPadding(false); return label;
    }

    private LinearLayout.LayoutParams cell(int width, int height) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(width, height);
        params.leftMargin = dp(3); params.rightMargin = dp(3); return params;
    }

    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_LONG).show(); }

    /**
     * Physical air-mouse remotes expose real Android mouse motion. Absolute
     * events continue through the system WebView unchanged; the overlay merely
     * follows them. Capture is used only for devices exposing relative motion.
     */
    private final class RemoteWebView extends WebView {
        private long relativeDownTime;
        RemoteWebView(android.content.Context context) { super(context); }

        private void followPointer(MotionEvent event) {
            if (pointerMode && pointer != null && !keyboardVisible && !settingsVisible
                    && (event.isFromSource(InputDevice.SOURCE_MOUSE)
                    || event.isFromSource(InputDevice.SOURCE_STYLUS)
                    || event.isFromSource(InputDevice.SOURCE_TOUCHPAD))) {
                if(remoteCursor!=null)remoteCursor.setVisibility(View.GONE);
                pointer.absolute(event.getX(), event.getY());
            }
        }

        @Override public boolean onHoverEvent(MotionEvent event) {
            followPointer(event);
            return super.onHoverEvent(event);
        }

        @Override public boolean onGenericMotionEvent(MotionEvent event) {
            if (event.isFromSource(InputDevice.SOURCE_MOUSE_RELATIVE)) return handleRelativeMotion(event);
            followPointer(event);
            // Native WebView handles real mouse wheels, hover and buttons.
            return super.onGenericMotionEvent(event);
        }

        @Override public boolean onTouchEvent(MotionEvent event) {
            followPointer(event);
            return super.onTouchEvent(event);
        }

        @Override public boolean onCapturedPointerEvent(MotionEvent event) {
            return handleRelativeMotion(event);
        }

        private boolean handleRelativeMotion(MotionEvent event) {
            if (!pointerMode || pointer == null || homeVisible || keyboardVisible || settingsVisible) return false;
            if(remoteCursor!=null)remoteCursor.setVisibility(View.GONE);
            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_MOVE || action == MotionEvent.ACTION_HOVER_MOVE) {
                // Relative samples are deltas, not accumulated positions. A
                // batched event must preserve every sample, including drags.
                for (int sample = 0; sample <= event.getHistorySize(); sample++) {
                    boolean current = sample == event.getHistorySize();
                    float dx = current ? event.getAxisValue(MotionEvent.AXIS_RELATIVE_X)
                            : event.getHistoricalAxisValue(MotionEvent.AXIS_RELATIVE_X, sample);
                    float dy = current ? event.getAxisValue(MotionEvent.AXIS_RELATIVE_Y)
                            : event.getHistoricalAxisValue(MotionEvent.AXIS_RELATIVE_Y, sample);
                    // Android capture also supplies the relative deltas in X/Y.
                    if (dx == 0 && dy == 0) {
                        dx = current ? event.getX() : event.getHistoricalX(sample);
                        dy = current ? event.getY() : event.getHistoricalY(sample);
                    }
                    pointer.relative(dx, dy);
                    if (relativeDownTime != 0) relativeTouch(MotionEvent.ACTION_MOVE);
                }
                return true;
            }
            if (action == MotionEvent.ACTION_SCROLL) {
                scrollBy(Math.round(-event.getAxisValue(MotionEvent.AXIS_HSCROLL) * dp(60)),
                        Math.round(-event.getAxisValue(MotionEvent.AXIS_VSCROLL) * dp(60)));
                return true;
            }
            boolean primary = event.getActionButton() == MotionEvent.BUTTON_PRIMARY
                    || (event.getButtonState() & MotionEvent.BUTTON_PRIMARY) != 0;
            if ((action == MotionEvent.ACTION_BUTTON_PRESS && primary) || action == MotionEvent.ACTION_DOWN) {
                if (relativeDownTime == 0) { relativeDownTime = SystemClock.uptimeMillis(); relativeTouch(MotionEvent.ACTION_DOWN); }
                return true;
            }
            if ((action == MotionEvent.ACTION_BUTTON_RELEASE && event.getActionButton() == MotionEvent.BUTTON_PRIMARY)
                    || action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                if (relativeDownTime != 0) {
                    relativeTouch(action == MotionEvent.ACTION_CANCEL ? MotionEvent.ACTION_CANCEL : MotionEvent.ACTION_UP);
                    relativeDownTime = 0;
                }
                return true;
            }
            return false;
        }

        private void relativeTouch(int action) {
            MotionEvent touch = MotionEvent.obtain(relativeDownTime, SystemClock.uptimeMillis(), action, pointer.x, pointer.y, 0);
            super.onTouchEvent(touch); touch.recycle();
        }

        @Override public void onPointerCaptureChange(boolean captured) {
            super.onPointerCaptureChange(captured);
            if (!captured && relativeDownTime != 0) { relativeTouch(MotionEvent.ACTION_CANCEL); relativeDownTime = 0; }
        }
    }

    /** Mouse input from the authorized phone uses normal hit testing in our own window. */
    private final class RemoteCursor extends View {
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        private float x,y;
        RemoteCursor(android.content.Context context){super(context);setClickable(false);setFocusable(false);setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);}
        void center(){x=getWidth()/2f;y=getHeight()/2f;invalidate();}
        @Override protected void onSizeChanged(int w,int h,int oldw,int oldh){
            super.onSizeChanged(w,h,oldw,oldh);
            if(oldw<=0||oldh<=0)center();
            else{x=Math.max(1,Math.min(Math.max(1,w-2),x*w/oldw));y=Math.max(1,Math.min(Math.max(1,h-2),y*h/oldh));invalidate();}
        }
        void show(){setVisibility(View.VISIBLE);bringToFront();if(pointer!=null)pointer.setVisibility(View.GONE);}
        void move(int dx,int dy){
            x=Math.max(1,Math.min(Math.max(1,getWidth()-2),x+dx*getWidth()/1000f));
            y=Math.max(1,Math.min(Math.max(1,getHeight()-2),y+dy*getHeight()/1000f));
            invalidate();
        }
        void click(){
            long now=SystemClock.uptimeMillis();
            MotionEvent down=MotionEvent.obtain(now,now,MotionEvent.ACTION_DOWN,x,y,0);
            MotionEvent up=MotionEvent.obtain(now,now+40,MotionEvent.ACTION_UP,x,y,0);
            down.setSource(InputDevice.SOURCE_TOUCHSCREEN);up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            try{root.dispatchTouchEvent(down);root.dispatchTouchEvent(up);}finally{down.recycle();up.recycle();if(pointer!=null)pointer.setVisibility(View.GONE);}
        }
        void scroll(int dx,int dy){
            long now=SystemClock.uptimeMillis();
            MotionEvent.PointerProperties properties=new MotionEvent.PointerProperties();properties.id=0;properties.toolType=MotionEvent.TOOL_TYPE_MOUSE;
            MotionEvent.PointerCoords coords=new MotionEvent.PointerCoords();coords.x=x;coords.y=y;coords.setAxisValue(MotionEvent.AXIS_HSCROLL,dx);coords.setAxisValue(MotionEvent.AXIS_VSCROLL,-dy);
            MotionEvent wheel=MotionEvent.obtain(now,now,MotionEvent.ACTION_SCROLL,1,new MotionEvent.PointerProperties[]{properties},new MotionEvent.PointerCoords[]{coords},0,0,1,1,0,0,InputDevice.SOURCE_MOUSE,0);
            try{root.dispatchGenericMotionEvent(wheel);}finally{wheel.recycle();show();}
        }
        @Override protected void onDraw(Canvas canvas){
            super.onDraw(canvas);
            android.graphics.Path arrow=new android.graphics.Path();arrow.moveTo(x,y);arrow.lineTo(x+dp(4),y+dp(22));arrow.lineTo(x+dp(9),y+dp(16));arrow.lineTo(x+dp(15),y+dp(25));arrow.lineTo(x+dp(20),y+dp(22));arrow.lineTo(x+dp(14),y+dp(13));arrow.lineTo(x+dp(22),y+dp(12));arrow.close();
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dp(3));paint.setStrokeJoin(Paint.Join.ROUND);paint.setColor(0xDD17151D);canvas.drawPath(arrow,paint);
            paint.setStyle(Paint.Style.FILL);paint.setColor(Color.WHITE);canvas.drawPath(arrow,paint);
        }
    }

    /** No page JavaScript is used to invent clicks; events use WebView hit-testing. */
    private final class Pointer extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private float x, y;
        private boolean positioned;
        Pointer(android.content.Context context) { super(context); setClickable(false); setFocusable(false); }
        // The phone cursor can keep this legacy drawing View GONE, so it may
        // never have been laid out. Coordinates belong to the actual WebView
        // receiving the input, not to the visibility of its cursor overlay.
        private int viewportWidth() { return browser == null ? 0 : browser.getWidth(); }
        private int viewportHeight() { return browser == null ? 0 : browser.getHeight(); }
        void center() {
            int width = viewportWidth(), height = viewportHeight();
            positioned = width > 0 && height > 0;
            if (positioned) { x = width / 2f; y = height / 2f; invalidate(); }
        }
        private boolean ensurePosition() { if (!positioned) center(); return positioned; }
        void absolute(float nextX, float nextY) {
            int width = viewportWidth(), height = viewportHeight();
            if (width <= 0 || height <= 0) return;
            x = Math.max(0, Math.min(width, nextX));
            y = Math.max(0, Math.min(height, nextY));
            positioned = true;
            setVisibility(View.VISIBLE); invalidate();
        }
        void relative(float dx, float dy) { if (ensurePosition()) absolute(x + dx, y + dy); }
        void move(int key, int repeats) {
            if (!ensurePosition()) return;
            float step = dp(repeats > 12 ? 30 : repeats > 4 ? 18 : 10);
            float edge = dp(24), bottom = viewportHeight() - edge;
            if (key == KeyEvent.KEYCODE_DPAD_LEFT) x -= step;
            if (key == KeyEvent.KEYCODE_DPAD_RIGHT) x += step;
            if (key == KeyEvent.KEYCODE_DPAD_UP) {
                if (y <= edge + 1) browser.scrollBy(0, -dp(repeats > 4 ? 120 : 70)); else y -= step;
            }
            if (key == KeyEvent.KEYCODE_DPAD_DOWN) {
                if (y >= bottom - 1) browser.scrollBy(0, dp(repeats > 4 ? 120 : 70)); else y += step;
            }
            x = Math.max(dp(8), Math.min(viewportWidth() - dp(8), x));
            y = Math.max(edge, Math.min(bottom, y));
            setVisibility(View.VISIBLE); invalidate();
        }
        void click() {
            if (!ensurePosition()) return;
            long now = SystemClock.uptimeMillis();
            MotionEvent down = MotionEvent.obtain(now, now, MotionEvent.ACTION_DOWN, x, y, 0);
            MotionEvent up = MotionEvent.obtain(now, now + 40, MotionEvent.ACTION_UP, x, y, 0);
            browser.dispatchTouchEvent(down); browser.dispatchTouchEvent(up);
            down.recycle(); up.recycle(); browser.requestFocus();
        }
        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas); float r = dp(9);
            paint.setStyle(Paint.Style.FILL); paint.setColor(0x35FF493E); canvas.drawCircle(x, y, r + dp(7), paint);
            paint.setColor(0x75FF493E); canvas.drawCircle(x, y, r + dp(2), paint);
            paint.setColor(Color.parseColor("#FF493E")); canvas.drawCircle(x, y, dp(5), paint);
            paint.setColor(Color.WHITE); canvas.drawCircle(x, y, dp(2), paint);
        }
    }

    /** Exact 19×17 pixel geometry from desktop/mouse/mouse-head.json. */
    private final class MouseMark extends View {
        private final Paint paint = new Paint();
        private final String[] pixels = {"0011100000000011100", "0111110000000111110", "1111111000001111111",
            "1111111000001111111", "1111111000001111111", "0111110000000111110", "0011100000000011100",
            "0000100110110010000", "0010100110110010100", "0001100000000011000", "1010110000000110101",
            "0001010000000101000", "0010001000001100100", "0100001000011000010", "0000011100110000000",
            "0000011111100000000", "0000011100000000000"};
        MouseMark(android.content.Context context) { super(context); }
        @Override protected void onDraw(Canvas canvas) {
            paint.setColor(text); float unit = Math.min(getWidth() / 19f, getHeight() / 17f);
            float left = (getWidth() - unit * 19) / 2, top = (getHeight() - unit * 17) / 2;
            for (int y = 0; y < 17; y++) for (int x = 0; x < 19; x++) if (pixels[y].charAt(x) == '1') {
                canvas.drawRect(left + x * unit, top + y * unit, left + (x + 1) * unit, top + (y + 1) * unit, paint);
            }
        }
    }
}
