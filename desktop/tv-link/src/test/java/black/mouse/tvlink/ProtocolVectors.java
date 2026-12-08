package black.mouse.tvlink;

/** Fixed public test secrets, never production credentials. */
public final class ProtocolVectors {
    public static void main(String[] args) throws Exception {
        String id="00112233445566778899aabbccddeeff";
        byte[] key=new byte[32],clientNonce=new byte[32],serverNonce=new byte[32];
        for(int i=0;i<32;i++){key[i]=(byte)i;clientNonce[i]=(byte)(32+i);serverNonce[i]=(byte)(64+i);}
        java.util.Map<String,Object> c2s=Wire.obj("type","auth","label","Mouse interoperability fixture");
        java.util.Map<String,Object> s2c=Wire.obj("type","pairing","device",Wire.obj("id",id,"name","Mouse TV"));
        try(SecureChannel client=new SecureChannel(true,id,key,clientNonce,serverNonce);SecureChannel server=new SecureChannel(false,id,key,clientNonce,serverNonce)){
            System.out.println(Wire.json(Wire.obj("fixture",true,"pairId",id,"key",Wire.b64(key),"clientNonce",Wire.b64(clientNonce),"serverNonce",Wire.b64(serverNonce),"c2s",Wire.obj("plaintext",c2s,"envelope",client.seal(c2s)),"s2c",Wire.obj("plaintext",s2c,"envelope",server.seal(s2c)))));
        }
    }
}
