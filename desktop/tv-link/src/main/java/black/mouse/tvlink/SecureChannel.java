package black.mouse.tvlink;

import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Protocol-1 PSK channel. Secrets never appear on the wire or in diagnostics. */
public final class SecureChannel implements AutoCloseable {
    public static final String CONTEXT="mouse-tv-port-v1";
    private final boolean client;
    private final String pairId;
    private byte[] sendKey,receiveKey;
    private long sent,received;
    private boolean closed;

    public SecureChannel(boolean client,String pairId,byte[] key,byte[] clientNonce,byte[] serverNonce) throws Exception {
        Wire.id(pairId);Wire.need(key.length==32&&clientNonce.length==32&&serverNonce.length==32,"Invalid key material");
        this.client=client;this.pairId=pairId;
        byte[] salt=sha(concat(Wire.bytes(CONTEXT),new byte[]{0},Wire.bytes(pairId),new byte[]{0},clientNonce,serverNonce));
        byte[] material=hkdf(key,salt,Wire.bytes(CONTEXT+":keys"),64);
        byte[] c2s=Arrays.copyOfRange(material,0,32),s2c=Arrays.copyOfRange(material,32,64);
        sendKey=client?c2s:s2c;receiveKey=client?s2c:c2s;Arrays.fill(material,(byte)0);
    }

    public synchronized Map<String,Object> seal(Map<String,Object> payload) throws Exception {
        Wire.need(!closed&&sent<Wire.MAX_INTEGER,"Closed or exhausted cipher");
        byte[] plain=Wire.bytes(Wire.json(payload));Wire.need(plain.length<=Wire.MAX_PLAIN,"Payload too large");
        long seq=sent+1;byte[] encrypted=crypt(Cipher.ENCRYPT_MODE,sendKey,client,seq,plain);
        Arrays.fill(plain,(byte)0);sent=seq;
        return Wire.obj("v",1,"seq",seq,"data",Wire.b64(encrypted));
    }

    public synchronized Map<String,Object> open(Map<String,Object> envelope) throws Exception {
        Wire.need(!closed&&received<Wire.MAX_INTEGER,"Closed or exhausted cipher");
        Wire.keys(envelope,"v","seq","data");long seq=Wire.integer(envelope.get("seq"));
        Wire.need(Wire.integer(envelope.get("v"))==1&&seq==received+1,"Replay or sequence gap");
        byte[] data=Wire.un64(envelope.get("data"),16,Wire.MAX_PLAIN+16);
        byte[] plain=crypt(Cipher.DECRYPT_MODE,receiveKey,!client,seq,data);
        try {Map<String,Object> value=Wire.parse(Wire.utf8(plain),Wire.MAX_PLAIN);received=seq;return value;}
        finally {Arrays.fill(plain,(byte)0);}
    }

    private byte[] crypt(int mode,byte[] key,boolean fromClient,long seq,byte[] value) throws Exception {
        byte[] iv=ByteBuffer.allocate(12).put(Wire.bytes(fromClient?"MTV1":"MTV2")).putLong(seq).array();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,iv));
        cipher.updateAAD(Wire.bytes(CONTEXT+":"+pairId+(fromClient?":c2s:":":s2c:")+seq));
        return cipher.doFinal(value);
    }

    static byte[] sha(byte[] value) throws Exception{return MessageDigest.getInstance("SHA-256").digest(value);}
    static byte[] hmac(byte[] key,byte[] value) throws Exception {Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(key,"HmacSHA256"));return mac.doFinal(value);}
    static byte[] hkdf(byte[] key,byte[] salt,byte[] info,int length) throws Exception {
        byte[] prk=hmac(salt,key),out=new byte[length],last=new byte[0];
        for(int i=1,at=0;at<length;i++){byte[] next=hmac(prk,concat(last,info,new byte[]{(byte)i}));Arrays.fill(last,(byte)0);last=next;int n=Math.min(last.length,length-at);System.arraycopy(last,0,out,at,n);at+=n;}
        Arrays.fill(prk,(byte)0);Arrays.fill(last,(byte)0);return out;
    }
    static byte[] concat(byte[]... parts){int size=0;for(byte[] part:parts)size+=part.length;byte[] out=new byte[size];int at=0;for(byte[] part:parts){System.arraycopy(part,0,out,at,part.length);at+=part.length;}return out;}
    @Override public synchronized void close(){closed=true;if(sendKey!=null)Arrays.fill(sendKey,(byte)0);if(receiveKey!=null)Arrays.fill(receiveKey,(byte)0);sendKey=receiveKey=null;}
}
