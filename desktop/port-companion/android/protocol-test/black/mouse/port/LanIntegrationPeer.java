package black.mouse.port;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.net.Socket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

/** Test-only phone adapter: real Java crypto/TCP, explicit synthetic consent. */
public final class LanIntegrationPeer {
    static BufferedOutputStream output;
    static void raw(Map<String,Object> value)throws Exception{output.write(Wire.bytes(Wire.json(value)));output.write(10);output.flush();}
    public static void main(String[] args)throws Exception{
        if(args.length!=3&&args.length!=4)throw new IllegalArgumentException("Expected test port, synthetic token, frame file and optional host");
        try(Socket socket=new Socket(args.length==4?args[3]:"127.0.0.1",Integer.parseInt(args[0]));SecurePeer phone=new SecurePeer(true)){
            socket.setSoTimeout(15000);BufferedInputStream input=new BufferedInputStream(socket.getInputStream());output=new BufferedOutputStream(socket.getOutputStream());
            raw(Wire.obj("v",1,"type","join","token",args[1]));
            phone.acceptHello(Wire.parse(Wire.line(input,Wire.MAX_HELLO),Wire.MAX_HELLO));raw(phone.hello());
            System.out.println("PORT_LAN_TEST_SAS "+phone.sas());
            raw(phone.seal(Wire.obj("type","approve")));
            Map<String,Object> approved=phone.open(Wire.parse(Wire.line(input,Wire.MAX_LINE),Wire.MAX_LINE));Wire.need("approve".equals(approved.get("type")),"Expected explicit test Mac consent");
            raw(phone.seal(Wire.obj("type","ready","capabilities",Wire.obj("notifications",false,"calls",false,"dataChannel",true),"consents",Wire.obj("notifications",false,"calls",false),"version",1)));
            raw(phone.seal(Wire.obj("type","screen-config","width",640,"height",360,"codec","h264")));
            Map<String,Object> ready=phone.open(Wire.parse(Wire.line(input,Wire.MAX_LINE),Wire.MAX_LINE));Wire.need("screen-ready".equals(ready.get("type")),"Expected renderer readiness");
            byte[] frame=Files.readAllBytes(Path.of(args[2]));ScreenFrames.emit(frame,1,0,true,false,value->{try{raw(phone.seal(value));}catch(Exception error){throw new RuntimeException(error);}});
            System.out.println("PORT_LAN_TEST_FRAME_SENT "+frame.length+" "+SecurePeer.hex(SecurePeer.sha(frame)));
            Map<String,Object> stopped=phone.open(Wire.parse(Wire.line(input,Wire.MAX_LINE),Wire.MAX_LINE));Wire.need("screen-stop".equals(stopped.get("type")),"Expected explicit test stop");
            raw(phone.seal(Wire.obj("type","screen-stop")));System.out.println("PORT_LAN_TEST_PASS");
        }
    }
}
