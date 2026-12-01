package black.mouse.home.port;


import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Arrays;
import java.util.HashSet;

/** The authenticated channel carries bounded intentions, never Android commands. */
public final class InputProtocol {
    public static final Set<String> KEYS=set("back","home","recents","enter","backspace","delete","left","right","up","down","select-all");
    public static final Set<String> REASONS=set("ok","invalid-input","not-ready","consent-required","accessibility-unavailable","locked","secure-field","unsupported","screen-changed","busy","cancelled","stale-session");
    private static final Set<String> TOUCH=set("down","move","up","cancel");
    private static Set<String> set(String... values){return Collections.unmodifiableSet(new HashSet<>(Arrays.asList(values)));}
    public static final class Point {public final int x,y;Point(int x,int y){this.x=x;this.y=y;}}
    public static final class Request {
        public final String id,kind,text,key,action;
        public final List<Point> points;
        public final int durationMs,width,height,x,y;
        Request(String id,String kind,String text,String key,List<Point> points,int durationMs,int width,int height){this.id=id;this.kind=kind;this.text=text;this.key=key;this.points=Collections.unmodifiableList(points);this.durationMs=durationMs;this.width=width;this.height=height;action="";x=y=0;}
        Request(String id,String action,int x,int y,int width,int height){this.id=id;kind="touch";text=key="";points=Collections.emptyList();durationMs=0;this.action=action;this.x=x;this.y=y;this.width=width;this.height=height;}
    }
    private InputProtocol(){}
    private static int number(Object value,int low,int high){long n=Wire.integer(value);Wire.need(n>=low&&n<=high,"Input number outside bounds");return(int)n;}
    public static Request parse(Map<String,Object> value){
        Wire.need("input".equals(value.get("type")),"Invalid input type");String id=Wire.id(value.get("id")),kind=Wire.string(value.get("kind"),16);
        if(kind.equals("touch")){
            Wire.keys(value,"type","id","kind","action","x","y","width","height");String action=Wire.string(value.get("action"),8);Wire.need(TOUCH.contains(action),"Invalid touch action");
            return new Request(id,action,number(value.get("x"),0,10000),number(value.get("y"),0,10000),number(value.get("width"),2,4096),number(value.get("height"),2,4096));
        }
        if(kind.equals("gesture")){
            Wire.keys(value,"type","id","kind","points","durationMs","width","height");List<Object> raw=Wire.array(value.get("points"));Wire.need(raw.size()>=1&&raw.size()<=64,"Invalid gesture size");List<Point> points=new ArrayList<>();
            for(Object point:raw){Map<String,Object> p=Wire.object(point);Wire.keys(p,"x","y");points.add(new Point(number(p.get("x"),0,10000),number(p.get("y"),0,10000)));}
            return new Request(id,kind,"","",points,number(value.get("durationMs"),40,3000),number(value.get("width"),2,4096),number(value.get("height"),2,4096));
        }
        if(kind.equals("text")){
            Wire.keys(value,"type","id","kind","text");String text=Wire.string(value.get("text"),4096);Wire.need(!text.isEmpty()&&text.indexOf('\0')<0,"Invalid input text");Wire.json(text);
            return new Request(id,kind,text,"",new ArrayList<>(),0,0,0);
        }
        Wire.need(kind.equals("key"),"Unknown input kind");Wire.keys(value,"type","id","kind","key");String key=Wire.string(value.get("key"),16);Wire.need(KEYS.contains(key),"Unknown key");return new Request(id,kind,"",key,new ArrayList<>(),0,0,0);
    }
    public static String gate(boolean sameSession,boolean approvedLan,boolean consent,boolean accessibility,boolean locked,boolean screenReady){
        if(!sameSession)return"stale-session";if(!approvedLan)return"not-ready";if(locked)return"locked";if(!consent)return"consent-required";if(!accessibility)return"accessibility-unavailable";if(!screenReady)return"not-ready";return"ok";
    }
    public static Map<String,Object> result(String id,String reason){Wire.id(id);Wire.need(REASONS.contains(reason),"Unknown input result");return Wire.obj("type","input-result","id",id,"ok",reason.equals("ok"),"reason",reason);}
}
