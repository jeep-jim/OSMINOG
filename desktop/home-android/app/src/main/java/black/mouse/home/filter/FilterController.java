package black.mouse.home.filter;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import java.net.IDN;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.mozilla.geckoview.GeckoResult;
import org.mozilla.geckoview.GeckoRuntime;
import org.mozilla.geckoview.WebExtension;

/** Application-scoped native policy owner; no bridge is exposed to site content. */
public final class FilterController {
    private static final String ID="mouse-filter@mouse.black";
    private final Context context;
    private volatile SharedPreferences prefs;
    private final Handler main=new Handler(Looper.getMainLooper());
    private WebExtension.Port port;
    private WebExtension installedExtension;
    /** Only the isolated geometry channel uses a session-specific delegate. */
    public WebExtension geometryExtension(){return installedExtension;}
    private GeckoResult<Void> installing;
    private final Map<Long,GeckoResult<Void>> policies=new HashMap<>();
    private long revision=0;
    private boolean ready=false;
    private int pageTop=0,pageBottom=0,pageWidth=1;
    private String state="Подготавливаем защиту";
    public FilterController(Context context){this.context=context.getApplicationContext();setProfile("guest");}
    /** Account switch changes policy only. The extension never persists page URLs. */
    public void setProfile(String profileKey){
        if(profileKey==null||profileKey.isEmpty()||profileKey.length()>256||profileKey.indexOf('\0')>=0)throw new IllegalArgumentException("Invalid filter profile");
        try{byte[] hash=MessageDigest.getInstance("SHA-256").digest(profileKey.getBytes(StandardCharsets.UTF_8));StringBuilder name=new StringBuilder("mouse-filter-policy-");for(byte value:hash)name.append(String.format(java.util.Locale.ROOT,"%02x",value&255));prefs=context.getSharedPreferences(name.toString(),Context.MODE_PRIVATE);}
        catch(java.security.NoSuchAlgorithmException impossible){throw new IllegalStateException(impossible);}
        if(ready)state=isEnabled()?"Защита включена":"Защита отключена";publish();
    }
    public boolean isEnabled(){return prefs.getBoolean("enabled",true);}
    public String status(){return state;}
    public void setEnabled(boolean value){if(!prefs.edit().putBoolean("enabled",value).commit())throw new IllegalStateException("Не удалось сохранить настройку защиты");if(ready)state=value?"Защита включена":"Защита отключена";publish();}
    public boolean isSiteExcluded(String url){String host=host(url);return !host.isEmpty()&&hosts().contains(host);}
    public GeckoResult<Void> setSiteExcluded(String url,boolean value){
        String host=host(url);if(host.isEmpty())throw new IllegalArgumentException("Откройте сайт HTTP или HTTPS");
        Set<String> next=hosts();if(value)next.add(host);else next.remove(host);
        if(next.size()>500)throw new IllegalStateException("Достигнут предел исключений");
        if(!prefs.edit().putStringSet("hosts",next).commit())throw new IllegalStateException("Не удалось сохранить исключение");
        GeckoResult<Void> result=new GeckoResult<>();publish(result);return result;
    }
    public GeckoResult<Void> install(GeckoRuntime runtime){
        // A recreated Activity reuses the live extension/port. Wait for its
        // current profile policy before allowing the replacement UI to load.
        if(ready&&port!=null){GeckoResult<Void> applied=new GeckoResult<>();publish(applied);return applied;}
        if(installing!=null)return installing;
        installing=new GeckoResult<>();final GeckoResult<Void> result=installing;
        main.postDelayed(()->{if(!ready&&installing==result){state="Защита не запустилась";installing=null;result.completeExceptionally(new IllegalStateException("Не удалось запустить защиту сайтов"));}},30000);
        runtime.getWebExtensionController().ensureBuiltIn("resource://android/assets/filter/",ID)
        .then(extension->runtime.getWebExtensionController().setAllowedInPrivateBrowsing(extension,true)).accept(extension->{
            installedExtension=extension;
            extension.setMessageDelegate(new WebExtension.MessageDelegate(){
                @Override public void onConnect(WebExtension.Port candidate){
                    if(candidate.sender.session!=null||!ID.equals(candidate.sender.webExtension.id)){candidate.disconnect();return;}
                    port=candidate;candidate.setDelegate(new WebExtension.PortDelegate(){
                        @Override public void onPortMessage(Object value,WebExtension.Port source){
                            if(source!=port||!(value instanceof JSONObject))return;
                            String type=((JSONObject)value).optString("type");
                            if("hello".equals(type)){publish();publishPageInsets();}
                            else if("ready".equals(type)){
                                long appliedRevision=((JSONObject)value).optLong("revision",-1);if(appliedRevision<1||appliedRevision>revision)return;
                                // A subscription update or an older profile ACK
                                // cannot release a replacement Activity's gate.
                                if(appliedRevision==revision){ready=true;state=isEnabled()?"Защита включена":"Защита отключена";if(installing!=null){GeckoResult<Void> pending=installing;installing=null;pending.complete(null);}}
                                GeckoResult<Void> applied=policies.remove(appliedRevision);if(applied!=null)applied.complete(null);
                            }
                            else if("updated".equals(type)&&ready)state=isEnabled()?"Защита включена":"Защита отключена";
                            else if("failed".equals(type)){ready=false;state="Защита не запустилась";failPolicies();if(installing!=null){GeckoResult<Void> pending=installing;installing=null;pending.completeExceptionally(new IllegalStateException(state));}}
                            else if("update-failed".equals(type))state="Работают сохранённые фильтры";
                        }
                        @Override public void onDisconnect(WebExtension.Port source){if(source==port){port=null;ready=false;failPolicies();}}
                    });publish();publishPageInsets();
                }
            },"mouse_filters");
        },error->{if(installing==result){installing=null;state="Защита не запустилась";result.completeExceptionally(error);}});
        return result;
    }
    private Set<String> hosts(){return new HashSet<>(prefs.getStringSet("hosts",new HashSet<>()));}
    private void failPolicies(){java.util.List<GeckoResult<Void>> waiting=new java.util.ArrayList<>(policies.values());policies.clear();for(GeckoResult<Void> pending:waiting)pending.completeExceptionally(new IllegalStateException("Не удалось применить настройку защиты. Попробуйте снова."));}
    private void publish(){publish(null);}
    /** Ephemeral chrome geometry only. No page content, URL or profile data enters this channel. */
    public void setPageInsets(int top,int bottom,int width){
        if(top<0||bottom<0||width<1||top>32768||bottom>32768||width>32768)return;
        if(pageTop==top&&pageBottom==bottom&&pageWidth==width)return;
        pageTop=top;pageBottom=bottom;pageWidth=width;publishPageInsets();
    }
    private void publishPageInsets(){
        if(port==null)return;
        try{port.postMessage(new JSONObject().put("type","page-insets").put("top",pageTop).put("bottom",pageBottom).put("width",pageWidth));}
        catch(Exception ignored){/* A reconnect sends the current geometry again. */}
    }
    private void publish(GeckoResult<Void> completion){
        Runnable send=()->{
            if(port==null){if(completion!=null)completion.completeExceptionally(new IllegalStateException("Защита сайтов ещё не подключена"));return;}
            long serial=++revision;
            try{
                if(completion!=null){policies.put(serial,completion);main.postDelayed(()->{GeckoResult<Void> pending=policies.remove(serial);if(pending!=null)pending.completeExceptionally(new IllegalStateException("Настройка защиты не подтверждена. Попробуйте снова."));},10000);}
                port.postMessage(new JSONObject().put("type","settings").put("revision",serial).put("enabled",isEnabled()).put("hosts",new JSONArray(hosts())));
            }catch(Exception error){if(completion!=null&&policies.remove(serial)!=null)completion.completeExceptionally(error);}
        };
        if(Looper.myLooper()==Looper.getMainLooper())send.run();else main.post(send);
    }
    static String host(String value){
        try{URI uri=new URI(value);if(!("http".equalsIgnoreCase(uri.getScheme())||"https".equalsIgnoreCase(uri.getScheme()))||uri.getUserInfo()!=null)return "";
            String host=uri.getHost();if(host==null||host.isEmpty())return "";return IDN.toASCII(host.toLowerCase(java.util.Locale.ROOT).replaceFirst("\\.$","")).toLowerCase(java.util.Locale.ROOT);
        }catch(Exception ignored){return "";}
    }
}
