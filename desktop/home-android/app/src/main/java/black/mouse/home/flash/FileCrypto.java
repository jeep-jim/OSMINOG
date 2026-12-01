package black.mouse.home.flash;

import java.security.MessageDigest;
import java.security.SecureRandom;

final class FileCrypto {
    private static final SecureRandom RANDOM=new SecureRandom();
    static String randomId(){byte[] bytes=new byte[16];RANDOM.nextBytes(bytes);return hex(bytes);}
    static String capability(){byte[] bytes=new byte[16];RANDOM.nextBytes(bytes);return Wire.b64(bytes);}
    static byte[] sha(byte[] value){try{return MessageDigest.getInstance("SHA-256").digest(value);}catch(Exception e){throw new IllegalStateException(e);}}
    static String hex(byte[] bytes){StringBuilder out=new StringBuilder();for(byte b:bytes)out.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return out.toString();}
}
