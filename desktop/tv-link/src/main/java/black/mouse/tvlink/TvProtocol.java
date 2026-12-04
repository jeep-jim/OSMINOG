package black.mouse.tvlink;

import java.net.URI;
import java.net.IDN;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

public final class TvProtocol {
    public static final List<String> CAPABILITIES=java.util.Collections.unmodifiableList(Arrays.asList("openUrl","loadMedia","key","pointer","media","state","revoke"));
    private TvProtocol(){}
    public static Map<String,Object> idleState(){return Wire.obj("view","home","status","idle","url","","title","","fullscreen",false,"positionMs",0,"durationMs",0);}
    public static void validateCommand(Map<String,Object> m){
        Wire.need("command".equals(m.get("type")),"Expected command");Wire.id(m.get("id"));String action=Wire.string(m.get("action"),24);
        switch(action){
            case "openUrl":Wire.keys(m,"type","id","action","url","fullscreen");webUrl(Wire.string(m.get("url"),8192));Wire.bool(m.get("fullscreen"));break;
            case "loadMedia":Wire.allowed(m,"type","id","action","url","mime","title");webUrl(Wire.string(m.get("url"),8192));if(m.containsKey("mime")){String mime=Wire.string(m.get("mime"),128);Wire.need(mime.isEmpty()||mime.matches("[A-Za-z0-9.+-]+/[A-Za-z0-9.+-]+"),"Invalid media MIME");}if(m.containsKey("title")){String title=Wire.string(m.get("title"),256);if(!title.isEmpty())Wire.label(title,256);}break;
            case "key":Wire.keys(m,"type","id","action","key");Wire.need(Arrays.asList("up","down","left","right","ok","back","home").contains(m.get("key")),"Unsupported key");break;
            case "pointer":
                String operation=Wire.string(m.get("operation"),16);
                if(operation.equals("move")||operation.equals("scroll")){
                    Wire.keys(m,"type","id","action","operation","dx","dy");
                    long limit=operation.equals("move")?1024:20;
                    long dx=Wire.signedInteger(m.get("dx")),dy=Wire.signedInteger(m.get("dy"));
                    Wire.need(Math.abs(dx)<=limit&&Math.abs(dy)<=limit,"Pointer delta outside range");
                }else{
                    Wire.keys(m,"type","id","action","operation");
                    Wire.need(operation.equals("click")||operation.equals("show"),"Unsupported pointer action");
                }
                break;
            case "media":Wire.keys(m,"type","id","action","operation");Wire.need(Arrays.asList("play","pause","toggle").contains(m.get("operation")),"Unsupported media action");break;
            case "state":Wire.keys(m,"type","id","action");break;
            default:throw new IllegalArgumentException("Unsupported command");
        }
    }
    public static void validateState(Map<String,Object> m){
        Wire.keys(m,"view","status","url","title","fullscreen","positionMs","durationMs");
        Wire.need(Arrays.asList("home","page","media").contains(m.get("view")),"Invalid view");
        Wire.need(Arrays.asList("idle","loading","opened","playing","paused","ended","error").contains(m.get("status")),"Invalid state");
        String url=Wire.string(m.get("url"),8192);if(!url.isEmpty())webUrl(url);
        Wire.string(m.get("title"),1024);Wire.bool(m.get("fullscreen"));Wire.integer(m.get("positionMs"));Wire.integer(m.get("durationMs"));
    }
    public static String webUrl(String value){
        Wire.need(value!=null&&Wire.bytes(value).length<=8192,"Invalid URL");
        for(int i=0;i<value.length();i++)Wire.need(!Character.isISOControl(value.charAt(i)),"Invalid URL control character");
        try {URI uri=new URI(value);String scheme=uri.getScheme();
            Wire.need(("http".equalsIgnoreCase(scheme)||"https".equalsIgnoreCase(scheme))&&uri.getRawUserInfo()==null&&uri.getRawAuthority()!=null,"HTTP(S) required");
            String host=uri.getHost();
            if(host==null){String authority=uri.getRawAuthority();Wire.need(!authority.contains("@")&&!authority.contains("%")&&!authority.contains(":"),"Invalid URL host");String ascii=IDN.toASCII(authority,IDN.USE_STD3_ASCII_RULES);Wire.need(Normalizer.normalize(authority,Normalizer.Form.NFC).equalsIgnoreCase(Normalizer.normalize(IDN.toUnicode(ascii),Normalizer.Form.NFC)),"Lossy host normalization");uri=new URI(scheme.toLowerCase(java.util.Locale.ROOT)+"://"+ascii+(uri.getRawPath()==null?"":uri.getRawPath())+(uri.getRawQuery()==null?"":"?"+uri.getRawQuery())+(uri.getRawFragment()==null?"":"#"+uri.getRawFragment()));host=uri.getHost();}
            Wire.need(host!=null&&!host.isEmpty()&&uri.getPort()!=0&&uri.getPort()<=65535,"Invalid URL host or port");return uri.toASCIIString();
        }catch(java.net.URISyntaxException error){throw new IllegalArgumentException("Invalid URL");}
    }
}
