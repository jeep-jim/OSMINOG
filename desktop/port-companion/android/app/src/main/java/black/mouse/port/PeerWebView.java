package black.mouse.port;

import android.annotation.SuppressLint;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.util.Map;
import java.util.HashMap;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** The only native bridge belongs to bundled HTTPS-origin assets, never a site. */
final class PeerWebView {
    static final String ORIGIN="https://port.mouse.invalid";
    final PortService service;final WebView view;final Handler main=new Handler(Looper.getMainLooper());
    final ThreadPoolExecutor disk=new ThreadPoolExecutor(1,1,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<>(16));
    volatile boolean loaded=false,dataOpen=false,disposed=false;
    volatile long epoch=0;volatile MainActivity activity;volatile PortFiles files;
    @SuppressLint("SetJavaScriptEnabled") PeerWebView(PortService service){this.service=service;view=new WebView(service);
        WebView.setWebContentsDebuggingEnabled(false);WebSettings settings=view.getSettings();settings.setJavaScriptEnabled(true);settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setAllowFileAccessFromFileURLs(false);settings.setAllowUniversalAccessFromFileURLs(false);settings.setDomStorageEnabled(false);settings.setDatabaseEnabled(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);settings.setMediaPlaybackRequiresUserGesture(true);settings.setSupportMultipleWindows(false);settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setSaveFormData(false);
        android.webkit.CookieManager.getInstance().setAcceptCookie(false);
        view.setWebChromeClient(new WebChromeClient(){@Override public void onPermissionRequest(PermissionRequest request){request.deny();}});
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap favicon){if(!(ORIGIN+"/peer.html").equals(url)){v.removeJavascriptInterface("PortNative");service.disconnect("Непредусмотренная навигация остановлена.");v.stopLoading();}}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){Uri u=request.getUrl();String path=u.getPath();
                if("GET".equals(request.getMethod())&&"https".equals(u.getScheme())&&"port.mouse.invalid".equals(u.getHost())&&u.getPort()==-1&&u.getUserInfo()==null&&u.getQuery()==null&&u.getFragment()==null&&(path.equals("/peer.html")||path.equals("/peer.js")||path.equals("/transfer.js"))){try{Map<String,String> headers=new HashMap<>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");return new WebResourceResponse(path.endsWith(".html")?"text/html":"text/javascript","UTF-8",200,"OK",headers,service.getAssets().open(path.substring(1)));}catch(Exception ignored){}}
                return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",new HashMap<>(),new ByteArrayInputStream(new byte[0]));
            }
        });
        view.addJavascriptInterface(new Bridge(),"PortNative");view.loadUrl(ORIGIN+"/peer.html");
    }
    void start(String peer){final long generation=++epoch;dataOpen=false;try{files=new PortFiles(service,peer);}catch(Exception e){service.disconnect("Не удалось подготовить приватное хранилище передачи.");return;}invoke("start",Wire.obj("peerDeviceId",peer,"epoch",generation,"clipboard",service.clipboardConsent,"automaticLinks",service.automaticLinks));}
    void settings(){if(service.ready())invoke("settings",Wire.obj("clipboard",service.clipboardConsent,"automaticLinks",service.automaticLinks));}
    void signal(Map<String,Object> value){if(service.ready())invoke("signal",value);}
    void command(String action,Map<String,Object> value){if(service.ready())invoke("command",Wire.obj("action",action,"payload",value));}
    private void invoke(String method,Map<String,Object> value){if(disposed)return;String json=Wire.json(value);main.post(()->{if(!disposed)view.evaluateJavascript("window.PortRTC && window.PortRTC."+method+"("+json+")",null);});}
    private void reply(long generation,String id,Object result,String error){if(disposed||generation!=epoch||!service.ready())return;invoke("reply",Wire.obj("id",id,"ok",error==null,"value",result,"error",error));}
    private void enqueue(Runnable operation){try{disk.execute(operation);}catch(java.util.concurrent.RejectedExecutionException e){service.disconnect("Очередь передачи превышена.");}}
    void selectFile(Uri uri){final long generation=epoch;PortFiles store=files;enqueue(()->{try{Wire.need(store!=null&&generation==epoch&&service.ready(),"Session changed");Map<String,Object> source=store.select(uri);if(generation==epoch&&service.ready())command("file-source",source);}catch(Exception e){MainActivity a=activity;if(a!=null)a.message("Файл не выбран: недостаточно места, недоступный документ или уже идёт передача.");}});}
    void reset(){++epoch;dataOpen=false;PortFiles previous=files;files=null;if(previous!=null){previous.closed=true;enqueue(previous::close);}invoke("reset",Wire.obj());MainActivity a=activity;if(a!=null&&a.inboundDialog!=null)a.inboundDialog.dismiss();service.changed();}
    void destroy(){disposed=true;++epoch;PortFiles previous=files;files=null;if(previous!=null){previous.closed=true;try{disk.execute(previous::close);}catch(Exception ignored){}}disk.shutdown();view.removeJavascriptInterface("PortNative");view.stopLoading();view.loadUrl("about:blank");view.destroy();activity=null;}
    final class Bridge {
        @JavascriptInterface public void post(String encoded){if(disposed)return;final Map<String,Object> m;
            try{m=Wire.parse(encoded,2*1048576);}catch(Exception e){service.disconnect("Неверное сообщение локального моста.");return;}
            String type;try{type=Wire.string(m.get("type"),32);}catch(Exception e){service.disconnect("Неверный тип локального сообщения.");return;}
            if(type.equals("boot")){try{Wire.keys(m,"type");}catch(Exception e){return;}main.post(()->{loaded=true;service.webReady();});return;}
            final long generation;try{generation=Wire.integer(m.get("epoch"));}catch(Exception e){return;}
            if(generation!=epoch||!service.ready())return;
            if(type.equals("signal")){try{Wire.keys(m,"type","epoch","value");Map<String,Object> signal=Wire.object(m.get("value"));PortService.validateRtc(signal);service.webSignal(signal);}catch(Exception e){service.disconnect("Неверный RTC сигнал.");}return;}
            if(type.equals("event")){try{Wire.keys(m,"type","epoch","name","value");String name=Wire.string(m.get("name"),32);Map<String,Object> value=Wire.object(m.get("value"));main.post(()->event(generation,name,value));}catch(Exception e){service.disconnect("Неверное событие канала.");}return;}
            if(type.equals("native")){nativeCall(generation,m);return;}service.disconnect("Неизвестная команда локального моста.");
        }
        private void nativeCall(long generation,Map<String,Object> m){final String id,action;final Map<String,Object> payload;
            try{Wire.keys(m,"type","epoch","id","action","payload");id=Wire.id(m.get("id"));action=Wire.string(m.get("action"),32);payload=Wire.object(m.get("payload"));Wire.need(java.util.Arrays.asList("bind-peer","choose-destination","read-block","write-block","source-hash","complete-file","finish","pause").contains(action),"Unknown native operation");}catch(Exception e){service.disconnect("Неверная файловая команда.");return;}
            if(action.equals("choose-destination")){main.post(()->{MainActivity a=activity;if(a==null||generation!=epoch||!service.ready()){reply(generation,id,null,"Откройте Port на телефоне для выбора папки.");return;}a.chooseDestination(uri->{if(generation!=epoch||!service.ready())return;if(uri==null){reply(generation,id,null,"Папка не выбрана.");return;}PortFiles store=files;enqueue(()->{try{Wire.need(store!=null&&generation==epoch&&service.ready(),"Session changed");reply(generation,id,store.destination(payload,uri),null);}catch(Exception e){reply(generation,id,null,"Папка или список файлов недоступны; существующие файлы не заменены.");}});});});return;}
            PortFiles store=files;enqueue(()->{try{Wire.need(generation==epoch&&service.ready()&&store!=null,"Session changed");reply(generation,id,store.call(action,payload),null);}catch(Exception e){reply(generation,id,null,"Файловая операция отклонена: разрешение, порядок, место или контрольная сумма.");}});
        }
    }
    private void event(long generation,String name,Map<String,Object> value){if(generation!=epoch||!service.ready())return;MainActivity a=activity;
        switch(name){case "data-open":dataOpen=true;service.status="Прямой DataChannel открыт. Уведомления и звонки зависят от отдельных разрешений.";service.changed();break;
            case "data-closed":dataOpen=false;service.status="Прямой DataChannel недоступен. Проверьте сетевой маршрут между устройствами.";service.changed();break;
            case "text":if(a!=null){try{Wire.keys(value,"v","type","kind","requestId","text");Wire.need(Wire.integer(value.get("v"))==1&&"text".equals(value.get("type")),"Wrong text");Wire.id(value.get("requestId"));Wire.need(java.util.Arrays.asList("clipboard","url","selection").contains(value.get("kind")),"Wrong text kind");Wire.string(value.get("text"),65536);a.incomingText(value);}catch(Exception e){service.disconnect("Неверный текстовый пакет.");}}break;
            case "file-offer":if(a!=null)a.fileOffer(value);else command("file-answer",Wire.obj("transferId",value.get("transferId"),"accepted",false));break;
            case "file-complete":service.status="Файлы переданы, проверены по SHA-256 и подтверждены получателем.";service.changed();break;
            case "file-error":service.status="Передача файлов остановлена; завершение не подтверждено.";service.changed();break;
            case "rtt":break; // A transport sample is not screen latency.
            default:break;
        }
    }
}
