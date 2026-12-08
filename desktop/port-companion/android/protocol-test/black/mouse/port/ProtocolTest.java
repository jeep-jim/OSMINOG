package black.mouse.port;

import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.AlgorithmParameters;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPrivateKeySpec;
import java.math.BigInteger;
import java.util.Arrays;
import java.util.Map;

/** Runs against production classes. The fixed keys below are public test vectors. */
public final class ProtocolTest {
    interface Action {void run()throws Exception;}
    static int count=0;
    static void test(String name,Action action)throws Exception{action.run();count++;System.out.println("PORT_PROTOCOL_PASS "+name);}
    static void check(boolean value){if(!value)throw new AssertionError("Protocol assertion failed");}
    static void rejects(Action action)throws Exception{try{action.run();}catch(Exception expected){return;}throw new AssertionError("Invalid operation accepted");}
    static byte[] hex(String s){byte[] out=new byte[s.length()/2];for(int i=0;i<out.length;i++)out[i]=(byte)Integer.parseInt(s.substring(2*i,2*i+2),16);return out;}
    static SecurePeer fixed(boolean phone,Map<String,Object> v)throws Exception{SecurePeer peer=new SecurePeer(phone);String side=phone?"phone":"mac";Map<String,Object> data=Wire.object(v.get(side));byte[] nonce=Wire.un64(data.get("nonce"),32,32);System.arraycopy(nonce,0,peer.nonce,0,32);
        AlgorithmParameters p=AlgorithmParameters.getInstance("EC");p.init(new ECGenParameterSpec("secp256r1"));ECParameterSpec spec=p.getParameterSpec(ECParameterSpec.class);
        peer.pair=new KeyPair(SecurePeer.decodePoint(Wire.un64(data.get("publicKey"),65,65)),KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(new BigInteger((String)data.get("privateKey"),16),spec)));return peer;}
    public static void main(String[] args)throws Exception{
        Map<String,Object> vector=Wire.parse(Files.readString(Path.of(args.length==0?"protocol-test/vectors.json":args[0])),65536);
        test("node-jdk-fixed-p256-hkdf-sas-aes-vector",()->{try(SecurePeer mac=fixed(false,vector);SecurePeer phone=fixed(true,vector)){
            mac.acceptHello(phone.hello());phone.acceptHello(mac.hello());check(Arrays.equals(mac.material,phone.material));check(SecurePeer.hex(mac.material).equals(vector.get("keyMaterial")));check(mac.sas().equals(vector.get("sas")));check(phone.peerDeviceId().equals(vector.get("peerDeviceId")));
            Map<String,Object> approved=mac.seal(Wire.obj("type","approve"));check(Wire.json(approved).equals(Wire.json(vector.get("macApprove"))));check(phone.open(approved).equals(Wire.obj("type","approve")));
            Map<String,Object> phoneApproved=phone.seal(Wire.obj("type","approve"));check(Wire.json(phoneApproved).equals(Wire.json(vector.get("phoneApprove"))));check(mac.open(phoneApproved).equals(Wire.obj("type","approve")));
        }});
        test("fresh-random-p256-session",()->{try(SecurePeer mac=new SecurePeer(false);SecurePeer phone=new SecurePeer(true)){mac.acceptHello(phone.hello());phone.acceptHello(mac.hello());check(mac.sas().equals(phone.sas()));check(mac.peerDeviceId().equals(phone.peerDeviceId()));for(int i=0;i<4;i++)check(phone.open(mac.seal(Wire.obj("type","approve"))).get("type").equals("approve"));}});
        test("rfc5869-hkdf-case-1",()->{byte[] ikm=new byte[22];Arrays.fill(ikm,(byte)11);check(SecurePeer.hex(SecurePeer.hkdf(ikm,hex("000102030405060708090a0b0c"),hex("f0f1f2f3f4f5f6f7f8f9"),42)).equals("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865"));});
        test("cipher-replay-refused",()->{try(SecurePeer a=new SecurePeer(false);SecurePeer b=new SecurePeer(true)){a.acceptHello(b.hello());b.acceptHello(a.hello());Map<String,Object> m=a.seal(Wire.obj("type","approve"));b.open(m);rejects(()->b.open(m));}});
        test("cipher-gap-refused",()->{try(SecurePeer a=new SecurePeer(false);SecurePeer b=new SecurePeer(true)){a.acceptHello(b.hello());b.acceptHello(a.hello());a.seal(Wire.obj("type","approve"));rejects(()->b.open(a.seal(Wire.obj("type","approve"))));}});
        test("tampered-tag-refused-without-consuming-sequence",()->{try(SecurePeer a=new SecurePeer(false);SecurePeer b=new SecurePeer(true)){a.acceptHello(b.hello());b.acceptHello(a.hello());Map<String,Object> original=a.seal(Wire.obj("type","approve")),bad=Wire.obj("v",1,"seq",1,"data",original.get("data"));byte[] body=Wire.un64(bad.get("data"),16,100);body[body.length-1]^=1;bad.put("data",Wire.b64(body));rejects(()->b.open(bad));check(b.received==0);check(b.open(original).get("type").equals("approve"));}});
        test("direction-confusion-refused",()->{try(SecurePeer a=new SecurePeer(false);SecurePeer b=new SecurePeer(true)){a.acceptHello(b.hello());b.acceptHello(a.hello());Map<String,Object> outgoing=b.seal(Wire.obj("type","approve"));rejects(()->b.open(outgoing));}});
        test("closed-peer-erases-key-material",()->{SecurePeer a=new SecurePeer(false),b=new SecurePeer(true);a.acceptHello(b.hello());byte[] retained=a.material;a.close();check(Arrays.equals(retained,new byte[64]));rejects(a::hello);rejects(()->a.seal(Wire.obj("type","approve")));b.close();});
        test("invalid-curve-point",()->{byte[] point=new byte[65];point[0]=4;rejects(()->SecurePeer.decodePoint(point));});
        test("compressed-point-refused",()->{byte[] point=new byte[33];point[0]=2;rejects(()->SecurePeer.decodePoint(point));});
        test("hello-version-and-role-fields",()->{try(SecurePeer a=new SecurePeer(false);SecurePeer b=new SecurePeer(true)){Map<String,Object> h=b.hello();h.put("v",2);rejects(()->a.acceptHello(h));h.put("v",1);h.put("label","Mouse");rejects(()->a.acceptHello(h));h.put("label","Port");h.put("extra",true);rejects(()->a.acceptHello(h));}});
        test("duplicate-hello-refused",()->{try(SecurePeer a=new SecurePeer(false);SecurePeer b=new SecurePeer(true)){a.acceptHello(b.hello());rejects(()->a.acceptHello(b.hello()));}});
        test("duplicate-json-key-refused",()->rejects(()->Wire.parse("{\"v\":1,\"v\":2}",100)));
        test("unexpected-envelope-fields-refused",()->{try(SecurePeer a=new SecurePeer(false);SecurePeer b=new SecurePeer(true)){a.acceptHello(b.hello());b.acceptHello(a.hello());Map<String,Object> m=a.seal(Wire.obj("type","approve"));m.put("nonce","fake");rejects(()->b.open(m));}});
        test("strict-utf8",()->rejects(()->Wire.line(new ByteArrayInputStream(new byte[]{(byte)0xc0,(byte)0xaf,10}),100)));
        test("line-size-and-incomplete-frame",()->{rejects(()->Wire.line(new ByteArrayInputStream(Wire.bytes("12345\n")),4));rejects(()->Wire.line(new ByteArrayInputStream(Wire.bytes("{}")),100));check(Wire.line(new ByteArrayInputStream(Wire.bytes("{}\n")),2).equals("{}"));});
        test("json-surrogates-unsafe-integers-and-tail",()->{rejects(()->Wire.parse("{\"x\":\"\\ud800\"}",100));rejects(()->Wire.parse("{\"x\":9007199254740992}",100));rejects(()->Wire.parse("{\"x\":1e2}",100));rejects(()->Wire.parse("{\"x\":01}",100));rejects(()->Wire.parse("{}[]",100));check(Wire.parse("{\"x\":\"\\ud83d\\ude42\"}",100).get("x").equals("🙂"));});
        test("base64url-canonical-only",()->{rejects(()->Wire.un64("AQ==",1,8));rejects(()->Wire.un64("AR",1,8));check(Wire.un64("AQ",1,1)[0]==1);});
        test("lan-qr-private-address-and-token",()->{
            for(String host:new String[]{"10.0.1.2","172.16.0.2","172.31.1.254","192.168.1.8"}){LanEndpoint e=LanEndpoint.parse("mouse-port://connect?host="+host+"&port=37548&token="+"ab".repeat(32));check(e.host.equals(host)&&e.port==37548&&e.token.equals("ab".repeat(32)));}
        });
        test("lan-qr-rejects-remote-command-and-ambiguous-endpoints",()->{
            String tail="&port=37548&token="+"ab".repeat(32);
            for(String host:new String[]{"127.0.0.1","8.8.8.8","localhost","mouse.black","192.168.1.255","192.168.01.2","172.32.0.1","10.0.0.0","[::1]"})rejects(()->LanEndpoint.parse("mouse-port://connect?host="+host+tail));
            for(String value:new String[]{"https://connect?host=10.0.0.2"+tail,"mouse-port://connect/path?host=10.0.0.2"+tail,"mouse-port://user@connect?host=10.0.0.2"+tail,"mouse-port://connect?host=10.0.0.2"+tail+"&host=10.0.0.3","mouse-port://connect?host=10.0.0.2"+tail+"#secret","mouse-port://connect?host=10.0.0.2&port=65536&token="+"ab".repeat(32),"mouse-port://connect?host=10.0.0.2&port=80&token="+"ab".repeat(32)})rejects(()->LanEndpoint.parse(value));
        });
        test("home-camera-qr-selects-same-encrypted-endpoint-as-app-link",()->{
            String token="ab".repeat(32);
            LanEndpoint qr=LanEndpoint.parseQr("http://192.168.1.8:42817/s/"+token+"#port=37548");
            LanEndpoint link=LanEndpoint.parseQr("mouse-port://connect?host=192.168.1.8&port=37548&token="+token);
            check(qr.host.equals(link.host)&&qr.port==link.port&&qr.token.equals(link.token));
        });
        test("home-camera-qr-never-selects-web-address-or-ambiguous-port",()->{
            String path="/s/"+"ab".repeat(32);
            for(String value:new String[]{
                    "https://192.168.1.8:42817"+path+"#port=37548",
                    "http://user@192.168.1.8:42817"+path+"#port=37548",
                    "http://8.8.8.8:42817"+path+"#port=37548",
                    "http://localhost:42817"+path+"#port=37548",
                    "http://192.168.1.8:042817"+path+"#port=37548",
                    "http://192.168.1.8:80"+path+"#port=37548",
                    "http://192.168.1.8:42817"+path+"?host=10.0.0.1#port=37548",
                    "http://192.168.1.8:42817"+path+"#port=80",
                    "http://192.168.1.8:42817"+path+"#port=65536",
                    "http://192.168.1.8:42817"+path+"#port=37548&port=37549",
                    "http://192.168.1.8:42817"+path+"/../other#port=37548",
                    "http://192.168.1.8:42817"+path,
                    "file:///s/"+"ab".repeat(32)+"#port=37548"})rejects(()->LanEndpoint.parseQr(value));
        });
        test("screen-frame-chunks-roundtrip-through-real-crypto",()->{
            byte[] original=new byte[ScreenFrames.MAX_FRAME_BYTES];for(int i=0;i<original.length;i++)original[i]=(byte)(i*31);
            java.io.ByteArrayOutputStream output=new java.io.ByteArrayOutputStream();java.util.List<Map<String,Object>> messages=new java.util.ArrayList<>();
            ScreenFrames.emit(original,7,1000000,true,false,messages::add);check(messages.size()==43);
            try(SecurePeer mac=new SecurePeer(false);SecurePeer phone=new SecurePeer(true)){mac.acceptHello(phone.hello());phone.acceptHello(mac.hello());
                for(int i=0;i<messages.size();i++){Map<String,Object> envelope=phone.seal(messages.get(i));check(Wire.bytes(Wire.json(envelope)).length<Wire.MAX_LINE);Map<String,Object> decoded=mac.open(envelope);check(Wire.integer(decoded.get("part"))==i&&Wire.integer(decoded.get("parts"))==43&&Wire.integer(decoded.get("sequence"))==7);output.write(Wire.un64(decoded.get("data"),1,ScreenFrames.CHUNK_BYTES));}
            }check(Arrays.equals(original,output.toByteArray()));
        });
        test("screen-frame-empty-and-oversize-refused",()->{
            rejects(()->ScreenFrames.emit(new byte[0],0,0,false,false,v->{}));rejects(()->ScreenFrames.emit(new byte[ScreenFrames.MAX_FRAME_BYTES+1],0,0,false,false,v->{}));rejects(()->ScreenFrames.emit(new byte[1],-1,0,false,false,v->{}));
        });
        System.out.println("PORT_PROTOCOL_TESTS_PASS "+count);
    }
}
