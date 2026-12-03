package black.mouse.tv.port;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import black.mouse.tvlink.TvServer;
import black.mouse.tvlink.Wire;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Device-private remembered pair secrets; no plaintext or software fallback. */
final class TvPairStore implements TvServer.PairStore {
    private static final String ALIAS="mouse-tv-port-pairs-v1";
    private final SharedPreferences preferences;
    private final byte[] aad;
    TvPairStore(Context context){preferences=context.getSharedPreferences("mouse-tv-port",Context.MODE_PRIVATE);aad=Wire.bytes("mouse-tv-pairs-v1:"+context.getPackageName());}
    synchronized String deviceId(){String id=preferences.getString("device-id",null);if(id==null){id=Wire.randomId();if(!preferences.edit().putString("device-id",id).commit())throw new IllegalStateException("Device identity unavailable");}return Wire.id(id);}
    private SecretKey secretKey() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).setRandomizedEncryptionRequired(true).build());return generator.generateKey();
    }
    private Map<String,Object> read() throws Exception {
        String encoded=preferences.getString("pairs-encrypted",null);if(encoded==null)return Wire.obj();
        byte[] value=Wire.un64(encoded,29,32768),iv=Arrays.copyOfRange(value,0,12);
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,secretKey(),new GCMParameterSpec(128,iv));cipher.updateAAD(aad);
        byte[] clear=cipher.doFinal(Arrays.copyOfRange(value,12,value.length));
        try{return Wire.parse(Wire.utf8(clear),16384);}finally{Arrays.fill(clear,(byte)0);}
    }
    private void write(Map<String,Object> pairs) throws Exception {
        byte[] clear=Wire.bytes(Wire.json(pairs));Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,secretKey());cipher.updateAAD(aad);
        byte[] encrypted;try{encrypted=cipher.doFinal(clear);}finally{Arrays.fill(clear,(byte)0);}
        byte[] iv=cipher.getIV(),value=new byte[iv.length+encrypted.length];System.arraycopy(iv,0,value,0,iv.length);System.arraycopy(encrypted,0,value,iv.length,encrypted.length);
        if(!preferences.edit().putString("pairs-encrypted",Wire.b64(value)).commit())throw new IllegalStateException("Pair storage unavailable");
    }
    @Override public synchronized String key(String id) throws Exception {Object entry=read().get(Wire.id(id));if(entry==null)return null;Map<String,Object> pair=Wire.object(entry);Wire.keys(pair,"key","label");String key=Wire.string(pair.get("key"),43);Wire.un64(key,32,32);return key;}
    @Override public synchronized void save(String id,String key,String label) throws Exception {Wire.id(id);Wire.un64(key,32,32);Wire.label(label,128);Map<String,Object> pairs=read();Wire.need(pairs.containsKey(id)||pairs.size()<8,"Too many remembered controllers");pairs.put(id,Wire.obj("key",key,"label",label));write(pairs);}
    @Override public synchronized void remove(String id) throws Exception {Map<String,Object> pairs=read();pairs.remove(Wire.id(id));write(pairs);}
    @Override public synchronized void clear(){if(!preferences.edit().remove("pairs-encrypted").commit())throw new IllegalStateException("Pair storage unavailable");}
}
