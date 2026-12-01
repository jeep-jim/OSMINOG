package black.mouse.home.port;


import java.net.URI;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.Map;

/** A QR may select one private IPv4 endpoint, never an arbitrary URL or command. */
public final class LanEndpoint {
    public final String host, token;
    public final int port;
    private LanEndpoint(String host,int port,String token){this.host=host;this.port=port;this.token=token;}
    /** The same QR opens an install page in a camera app and pairs in Mouse Home.
     * The TCP port lives in a fragment: browsers never send it to the HTTP page.
     * No URL is fetched, followed or opened by this parser. */
    public static LanEndpoint parseQr(String value) throws Exception {
        Wire.need(value!=null&&value.length()<=512,"Invalid Port QR");
        if(value.startsWith("mouse-port:"))return parse(value);
        URI uri=new URI(value);
        Wire.need("http".equals(uri.getScheme())&&privateIPv4(uri.getHost())
                &&uri.getRawUserInfo()==null&&uri.getRawQuery()==null
                &&uri.getPort()>=1024&&uri.getPort()<=65535
                &&uri.getRawAuthority().equals(uri.getHost()+":"+uri.getPort())
                &&uri.getRawPath()!=null&&uri.getRawPath().matches("/s/[a-f0-9]{64}")
                &&uri.getRawFragment()!=null&&uri.getRawFragment().matches("port=[1-9][0-9]{3,4}"),"Invalid Port QR");
        int port=Integer.parseInt(uri.getRawFragment().substring(5));
        Wire.need(port>=1024&&port<=65535,"Invalid Port port");
        return new LanEndpoint(uri.getHost(),port,uri.getRawPath().substring(3));
    }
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
