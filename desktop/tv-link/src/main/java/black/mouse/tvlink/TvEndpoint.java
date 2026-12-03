package black.mouse.tvlink;

import java.net.URI;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.Map;

/** A pairing URI selects a private LAN endpoint. Parsing never fetches a URL. */
public final class TvEndpoint {
    public final String host,pairId,key;
    public final int port;
    public TvEndpoint(String host,int port,String pairId,String key){
        Wire.need(privateIPv4(host)&&port>=1&&port<=65535,"Invalid TV endpoint");
        Wire.id(pairId);Wire.un64(key,32,32);this.host=host;this.port=port;this.pairId=pairId;this.key=key;
    }
    public static TvEndpoint parseQr(String value){
        try {
            Wire.need(value!=null&&Wire.bytes(value).length<=2048,"Invalid TV pairing code");
            URI uri=new URI(value.trim());
            Wire.need("mouse-tv".equals(uri.getScheme())&&"pair".equals(uri.getHost())&&uri.getPort()==-1&&uri.getRawUserInfo()==null&&uri.getRawFragment()==null&&(uri.getRawPath()==null||uri.getRawPath().isEmpty()),"Invalid TV pairing code");
            Wire.need(uri.getRawQuery()!=null,"Missing pairing fields");Map<String,String> fields=new HashMap<>();
            for(String item:uri.getRawQuery().split("&",-1)){String[] pair=item.split("=",-1);Wire.need(pair.length==2,"Invalid pairing field");String name=URLDecoder.decode(pair[0],"UTF-8"),content=URLDecoder.decode(pair[1],"UTF-8");Wire.need(!fields.containsKey(name),"Duplicate pairing field");fields.put(name,content);}
            Wire.need(fields.size()==5&&"1".equals(fields.get("v"))&&fields.containsKey("host")&&fields.containsKey("port")&&fields.containsKey("id")&&fields.containsKey("key"),"Wrong TV pairing version or fields");
            String port=fields.get("port");Wire.need(port.matches("[1-9][0-9]{0,4}"),"Invalid TV port");
            return new TvEndpoint(fields.get("host"),Integer.parseInt(port),fields.get("id"),fields.get("key"));
        }catch(IllegalArgumentException error){throw error;}catch(Exception error){throw new IllegalArgumentException("Invalid TV pairing code");}
    }
    public String toQr(){return "mouse-tv://pair?v=1&host="+host+"&port="+port+"&id="+pairId+"&key="+key;}
    public TvEndpoint withAddress(String host,int port){return new TvEndpoint(host,port,pairId,key);}
    @Override public String toString(){return "Mouse TV endpoint (pairing secret hidden)";}
    public static boolean privateIPv4(String value){
        if(value==null)return false;String[] pieces=value.split("\\.",-1);if(pieces.length!=4)return false;int[] p=new int[4];
        for(int i=0;i<4;i++){if(!pieces[i].matches("0|[1-9][0-9]{0,2}"))return false;try{p[i]=Integer.parseInt(pieces[i]);}catch(NumberFormatException error){return false;}if(p[i]>255)return false;}
        return p[0]==10||(p[0]==172&&p[1]>=16&&p[1]<=31)||(p[0]==192&&p[1]==168);
    }
}
