package black.mouse.home

import android.annotation.SuppressLint
import android.app.Dialog
import android.webkit.*
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

@SuppressLint("SetJavaScriptEnabled")
fun openOwner(activity:MainActivity,language:String){
 val dialog=Dialog(activity,android.R.style.Theme_Material_NoActionBar)
 val view=WebView(activity)
 val pool=java.util.concurrent.Executors.newFixedThreadPool(3)
 var closed=false
 view.settings.apply { javaScriptEnabled=true;allowFileAccess=false;allowContentAccess=false;blockNetworkLoads=true }
 view.webViewClient=object:WebViewClient(){
  override fun shouldOverrideUrlLoading(v:WebView,r:WebResourceRequest)=true
 }
 view.addJavascriptInterface(object{
  @JavascriptInterface fun send(id:Int,raw:String){
   pool.execute {
    val result=runCatching {
     val q=JSONObject(raw)
     val path=q.getString("path")
     require(Regex("challenge|control/(login|renew|logout|overview|user|operate|regions|recommendations/(global|[a-z]{2}))").matches(path))
     val conn=URL("https://mouse.black/v1/accounts/"+path).openConnection() as HttpsURLConnection
     try {
      conn.instanceFollowRedirects=false
      conn.connectTimeout=12000;conn.readTimeout=25000
      conn.requestMethod=q.getString("method").also {require(it in listOf("POST","GET","PUT"))}
      val auth=q.getString("authorization")
      if(auth.isNotEmpty())conn.setRequestProperty("Authorization",auth)
      if(conn.requestMethod!="GET"){
       conn.doOutput=true
       conn.setRequestProperty("Content-Type","application/json")
       conn.outputStream.use{it.write(q.getString("payload").toByteArray())}
      }
      val status=conn.responseCode
      JSONObject().put("status",status).put("data",if(status in 200..299)conn.inputStream.bufferedReader().use{it.readText()} else "")
     }finally{conn.disconnect()}
    }.getOrElse{JSONObject().put("status",0)}
    activity.runOnUiThread{if(!closed)view.evaluateJavascript("window.receiveOwner("+id+","+result.toString()+")",null)}
   }
  }
 },"MouseOwner")
 dialog.setContentView(view)
 dialog.setOnDismissListener{closed=true;pool.shutdownNow();view.removeJavascriptInterface("MouseOwner");view.destroy()}
 dialog.show()
 view.loadDataWithBaseURL("https://owner.mouse.invalid/",activity.assets.open("owner.html").bufferedReader().use{it.readText()}.replace("MOUSE_DEVICE_LANGUAGE",language.takeIf{Regex("[a-zA-Z-]{2,12}").matches(it)}?:"en"),"text/html","UTF-8",null)
}