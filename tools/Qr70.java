import com.google.zxing.*;
import com.google.zxing.qrcode.*;
import com.google.zxing.common.*;
import java.util.Map;
import java.io.*;
import javax.imageio.ImageIO;
class Qr70 {
 public static void main(String[] args)throws Exception{
  var data=System.in.readAllBytes();
  if(data[0]=='M'){
   var m=new QRCodeWriter().encode(new String(data),BarcodeFormat.QR_CODE,1,1,Map.of(EncodeHintType.MARGIN,0,EncodeHintType.ERROR_CORRECTION,com.google.zxing.qrcode.decoder.ErrorCorrectionLevel.M));
   for(int y=0;y<m.getHeight();y++)for(int x=0;x<m.getWidth();x++)System.out.print(m.get(x,y)?'1':'0');
  }else{
   var b=ImageIO.read(new ByteArrayInputStream(data));int w=b.getWidth(),h=b.getHeight();
   var src=new RGBLuminanceSource(w,h,b.getRGB(0,0,w,h,null,0,w));
   System.out.print(new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(src)),Map.of(DecodeHintType.TRY_HARDER,true)).getText());
  }
 }
}