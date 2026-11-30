package black.mouse.port;

import java.net.URI;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.Map;

/** A QR may select one private IPv4 endpoint, never an arbitrary URL or command. */
public final class LanEndpoint {
    public final String host, token;
    public final int port;
    private LanEndpoint(String host,int port,String token){this.host=host;this.port=port;this.token=token;}
    public static LanEndpoint parse(String value) throws Exception {
        Wire.need(value!=null&&value.length()<=512,"Invalid Port link");
        URI uri=new URI(value);
        Wire.need("mouse-port".equals(uri.getScheme())&&"connect".equals(uri.getHost())&&uri.getPort()==-1&&uri.getRawUserInfo()==null&&uri.getRawFragment()==null&&(uri.getRawPath()==null||uri.getRawPath().isEmpty()),"Invalid Port link");
        Map<String,String> fields=new HashMap<>();
        Wire.need(uri.getRawQuery()!=null,"Missing Port endpoint");
        for(String item:uri.getRawQuery().split("&",-1)){
            String[] pair=item.split("=",-1);Wire.need(pair.length==2,"Invalid Port endpoint");
            String name=URLDecoder.decode(pair[0],"UTF-8"),content=URLDecoder.decode(pair[1],"UTF-8");
            Wire.need(fields.put(name,content)==null,"Duplicate Port endpoint field");
        }
        Wire.need(fields.size()==3&&fields.containsKey("host")&&fields.containsKey("port")&&fields.containsKey("token"),"Invalid Port endpoint fields");
        String host=fields.get("host"),port=fields.get("port"),token=fields.get("token");
        Wire.need(privateIPv4(host)&&port.matches("[1-9][0-9]{3,4}")&&token.matches("[a-f0-9]{64}"),"Invalid Port endpoint");
        int number=Integer.parseInt(port);Wire.need(number>=1024&&number<=65535,"Invalid Port port");
        return new LanEndpoint(host,number,token);
    }
    static boolean privateIPv4(String host){
        if(host==null)return false;String[] parts=host.split("\\.",-1);if(parts.length!=4)return false;int[] octets=new int[4];
        for(int i=0;i<4;i++){if(!parts[i].matches("0|[1-9][0-9]{0,2}"))return false;octets[i]=Integer.parseInt(parts[i]);if(octets[i]>255)return false;}
        return (octets[0]==10||(octets[0]==172&&octets[1]>=16&&octets[1]<=31)||(octets[0]==192&&octets[1]==168))&&octets[3]!=0&&octets[3]!=255;
    }
}
