package black.mouse.home.port;


import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.security.AlgorithmParameters;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Protocol 1 cryptography. No persisted peer keys, plaintext logs, or downgrade. */
public final class SecurePeer implements AutoCloseable {
    static final String CONTEXT="mouse-port-companion-v1";
    final boolean phone; final byte[] nonce=new byte[32]; KeyPair pair;
    byte[] material,sendKey,receiveKey; String sas,peerDeviceId;
    long sent=0,received=0; boolean closed=false;
    public SecurePeer(boolean phone) throws Exception {
        this.phone=phone;new SecureRandom().nextBytes(nonce);
        KeyPairGenerator generator=KeyPairGenerator.getInstance("EC");generator.initialize(new ECGenParameterSpec("secp256r1"));pair=generator.generateKeyPair();
    }
    public Map<String,Object> hello(){Wire.need(!closed,"Closed peer");return Wire.obj("v",1,"type","hello","nonce",Wire.b64(nonce),"publicKey",Wire.b64(point((ECPublicKey)pair.getPublic())),"label",phone?"Port":"Mouse");}
    public synchronized void acceptHello(Map<String,Object> m) throws Exception {
        Wire.need(!closed&&material==null,"Duplicate hello");Wire.keys(m,"v","type","nonce","publicKey","label");
        Wire.need(Wire.integer(m.get("v"))==1&&"hello".equals(m.get("type"))&&(phone?"Mouse":"Port").equals(m.get("label")),"Wrong protocol peer");
        byte[] otherNonce=Wire.un64(m.get("nonce"),32,32),encoded=Wire.un64(m.get("publicKey"),65,65);
        ECPublicKey publicKey=decodePoint(encoded);KeyAgreement agreement=KeyAgreement.getInstance("ECDH");agreement.init(pair.getPrivate());agreement.doPhase(publicKey,true);byte[] shared=agreement.generateSecret();
        byte[] macNonce=phone?otherNonce:nonce,phoneNonce=phone?nonce:otherNonce;
        byte[] salt=sha(concat(Wire.bytes(CONTEXT),new byte[]{0},macNonce,phoneNonce));
        material=hkdf(shared,salt,Wire.bytes(CONTEXT+":keys"),64);Arrays.fill(shared,(byte)0);
        byte[] c2s=Arrays.copyOfRange(material,0,32),s2c=Arrays.copyOfRange(material,32,64);
        sendKey=phone?s2c:c2s;receiveKey=phone?c2s:s2c;
        byte[] check=hmac(material,Wire.bytes(CONTEXT+":sas"));long number=Integer.toUnsignedLong(ByteBuffer.wrap(check).getInt());
        sas=String.format(Locale.ROOT,"%06d",number%1000000);peerDeviceId=hex(sha(concat(macNonce,phoneNonce))).substring(0,32);
    }
    public synchronized String sas(){Wire.need(!closed&&sas!=null,"Handshake unavailable");return sas;}
    public synchronized String peerDeviceId(){Wire.need(!closed&&peerDeviceId!=null,"Handshake unavailable");return peerDeviceId;}
    public synchronized Map<String,Object> seal(Map<String,Object> payload) throws Exception {
        Wire.need(!closed&&sendKey!=null&&sent<Wire.MAX_INTEGER,"Closed or exhausted cipher");long seq=sent+1;
        byte[] plain=Wire.bytes(Wire.json(payload));Wire.need(plain.length<=180000,"Encrypted payload too large");
        byte[] encrypted=crypt(Cipher.ENCRYPT_MODE,sendKey,phone,seq,plain);sent=seq;
        return Wire.obj("v",1,"seq",seq,"data",Wire.b64(encrypted));
    }
    public synchronized Map<String,Object> open(Map<String,Object> envelope) throws Exception {
        Wire.need(!closed&&receiveKey!=null&&received<Wire.MAX_INTEGER,"Closed or exhausted cipher");Wire.keys(envelope,"v","seq","data");
        long seq=Wire.integer(envelope.get("seq"));Wire.need(Wire.integer(envelope.get("v"))==1&&seq==received+1,"Replay or sequence gap");
        byte[] data=Wire.un64(envelope.get("data"),16,180016),plain=crypt(Cipher.DECRYPT_MODE,receiveKey,!phone,seq,data);
        Map<String,Object> payload=Wire.parse(Wire.utf8(plain),180000);Arrays.fill(plain,(byte)0);received=seq;return payload;
    }
    private static byte[] crypt(int mode,byte[] key,boolean fromPhone,long seq,byte[] value) throws Exception {
        byte[] nonce=ByteBuffer.allocate(12).put(Wire.bytes(fromPhone?"MPC2":"MPC1")).putLong(seq).array();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(mode,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,nonce));
        cipher.updateAAD(Wire.bytes(CONTEXT+(fromPhone?":s2c:":":c2s:")+seq));return cipher.doFinal(value);
    }
    static byte[] point(ECPublicKey key){byte[] out=new byte[65];out[0]=4;fixed(key.getW().getAffineX(),out,1);fixed(key.getW().getAffineY(),out,33);return out;}
    private static void fixed(BigInteger v,byte[] target,int at){byte[] b=v.toByteArray();int skip=b.length>32?b.length-32:0;System.arraycopy(b,skip,target,at+32-(b.length-skip),b.length-skip);}
    static ECPublicKey decodePoint(byte[] bytes) throws Exception {
        Wire.need(bytes.length==65&&bytes[0]==4,"Expected uncompressed P-256 point");
        AlgorithmParameters parameters=AlgorithmParameters.getInstance("EC");parameters.init(new ECGenParameterSpec("secp256r1"));ECParameterSpec spec=parameters.getParameterSpec(ECParameterSpec.class);
        BigInteger x=new BigInteger(1,Arrays.copyOfRange(bytes,1,33)),y=new BigInteger(1,Arrays.copyOfRange(bytes,33,65)),p=((ECFieldFp)spec.getCurve().getField()).getP();
        Wire.need(x.compareTo(p)<0&&y.compareTo(p)<0&&y.multiply(y).mod(p).equals(x.multiply(x).multiply(x).add(spec.getCurve().getA().multiply(x)).add(spec.getCurve().getB()).mod(p)),"Point is not on P-256");
        return (ECPublicKey)KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x,y),spec));
    }
    static byte[] hkdf(byte[] ikm,byte[] salt,byte[] info,int length) throws Exception {byte[] prk=hmac(salt,ikm),out=new byte[length],last=new byte[0];for(int i=1,at=0;at<length;i++){last=hmac(prk,concat(last,info,new byte[]{(byte)i}));int n=Math.min(last.length,length-at);System.arraycopy(last,0,out,at,n);at+=n;}Arrays.fill(prk,(byte)0);return out;}
    static byte[] hmac(byte[] key,byte[] value) throws Exception {Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(key,"HmacSHA256"));return mac.doFinal(value);}
    public static byte[] sha(byte[] value) throws Exception{return MessageDigest.getInstance("SHA-256").digest(value);}
    public static String hex(byte[] bytes){StringBuilder s=new StringBuilder();for(byte b:bytes)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
    static byte[] concat(byte[]... values){int size=0;for(byte[] value:values)size+=value.length;byte[] out=new byte[size];int at=0;for(byte[] value:values){System.arraycopy(value,0,out,at,value.length);at+=value.length;}return out;}
    public synchronized void close(){closed=true;for(byte[] value:new byte[][]{material,sendKey,receiveKey,nonce})if(value!=null)Arrays.fill(value,(byte)0);material=sendKey=receiveKey=null;pair=null;sas=null;peerDeviceId=null;}
}
