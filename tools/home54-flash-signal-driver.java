package black.mouse.home.flash;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Test process uses the production Android-native signaling class, not a port. */
final class FlashSignalDriver {
    public static void main(String[] args)throws Exception {
        if(args.length!=1)throw new IllegalArgumentException("A loopback test broker is required");
        try(SignalClient client=new SignalClient(args[0],true);BufferedReader reader=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8))){
            for(String line;(line=reader.readLine())!=null;){
                Map<String,Object> message=Wire.parse(line,200*1024);Object id=message.get("id");
                try{Map<String,Object> result=client.call(Wire.object(message.get("payload")));System.out.println(Wire.json(Wire.obj("id",id,"ok",true,"value",result)));}
                catch(Exception error){System.out.println(Wire.json(Wire.obj("id",id,"ok",false,"error","Native operation rejected")));}
                System.out.flush();
            }
        }
    }
}
