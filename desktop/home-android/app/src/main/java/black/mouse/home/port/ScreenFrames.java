package black.mouse.home.port;


import java.util.Arrays;
import java.util.Map;
import java.util.function.Consumer;

/** Bounded encrypted protocol chunks; no frame can exhaust the sender queue. */
public final class ScreenFrames {
    public static final int CHUNK_BYTES=49152, MAX_FRAME_BYTES=2097152;
    private ScreenFrames(){}
    public static void emit(byte[] bytes,long sequence,long pts,boolean key,boolean config,Consumer<Map<String,Object>> send){
        Wire.need(bytes!=null&&bytes.length>0&&bytes.length<=MAX_FRAME_BYTES&&sequence>=0&&pts>=0,"Invalid screen frame");
        int parts=(bytes.length+CHUNK_BYTES-1)/CHUNK_BYTES;
        for(int part=0;part<parts;part++)send.accept(Wire.obj("type","screen-frame","sequence",sequence,"pts",pts,"key",key,"config",config,"part",part,"parts",parts,"data",Wire.b64(Arrays.copyOfRange(bytes,part*CHUNK_BYTES,Math.min(bytes.length,(part+1)*CHUNK_BYTES)))));
    }
}
