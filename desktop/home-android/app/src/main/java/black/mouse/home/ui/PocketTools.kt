package black.mouse.home.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import black.mouse.home.model.*
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONArray
import com.google.zxing.*
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.*

@Composable internal fun LanguageMenu(state: HomeState) {
 var show by remember { mutableStateOf(false) }
 var query by remember { mutableStateOf("") }
 Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp),verticalAlignment=Alignment.CenterVertically) {
  listOf("ru" to "Русский","en" to "English").forEach { (code,label) ->
   FilterChip(selected=state.language==code,onClick={state.chooseLanguage(code)},modifier=Modifier.testTag("welcome_language_"+code),label={Text(label)})
  }
  OutlinedButton({query="";show=true},Modifier.weight(1f),contentPadding=PaddingValues(5.dp)) {
   Text(if(state.language in listOf("ru","en")) "72 ▾" else HomeLanguages.welcomeOptions[state.language].orEmpty()+" ▾",maxLines=1)
  }
 }
 if(show) Dialog({show=false}) {
  Surface(shape=RoundedCornerShape(24.dp)) {
   Column(Modifier.padding(16.dp)) {
    OutlinedTextField(query,{query=it},singleLine=true,label={Text(state.text("Поиск языка","Find language"))})
    val entries=HomeLanguages.welcomeOptions.entries.filter { it.key.contains(query.trim(),true)||it.value.contains(query.trim(),true)||java.util.Locale.forLanguageTag(it.key).getDisplayLanguage(java.util.Locale.forLanguageTag(state.language)).contains(query.trim(),true) }
    if(entries.isEmpty()) Text(state.text("Язык не найден","Language not found"))
    LazyColumn(Modifier.weight(1f,false)) {
     items(entries,key={it.key}) { (code,label) ->
      TextButton({state.chooseLanguage(code);show=false}, Modifier.fillMaxWidth().testTag("picker_language_"+code)) {
       Text(if(state.language==code) "✓  "+label else label)
      }
     }
    }
    TextButton({show=false}){Text(state.text("Отмена","Cancel"))}
   }
  }
 }
}

private fun qrImage(s:String):ImageBitmap? = runCatching {
 val m=QRCodeWriter().encode(s,BarcodeFormat.QR_CODE,640,640,mapOf(EncodeHintType.CHARACTER_SET to "UTF-8"))
 val pixels=IntArray(m.width*m.height){if(m[it%m.width,it/m.width]) android.graphics.Color.BLACK else android.graphics.Color.WHITE}
 Bitmap.createBitmap(pixels,m.width,m.height,Bitmap.Config.ARGB_8888).asImageBitmap()
}.getOrNull()

@Composable internal fun PocketTools(state: HomeState, query:String, launch:(String)->Unit) {
 val context=LocalContext.current
 val words=remember(state.language) {
  val rows=JSONArray(context.assets.open("store198.json").bufferedReader().use{it.readText()})
  (0 until rows.length()).map{rows.getJSONObject(it)}.first{it.getString("code")==state.language}
 }
 val picks=remember {
  val rows=JSONArray(context.assets.open("picks198.json").bufferedReader().use{it.readText()})
  (0 until rows.length()).map{
   val row=rows.getJSONObject(it)
   val bytes=Base64.decode(row.getString("png"),Base64.DEFAULT)
   row.getString("host") to BitmapFactory.decodeByteArray(bytes,0,bytes.size).asImageBitmap()
  }
 }
 val prefs=remember {context.getSharedPreferences("mouse-tools",0)}
 val key="qr."+state.profileKey
 var installed by remember(key){mutableStateOf(prefs.getBoolean(key,false))}
 var visible by remember(key){mutableStateOf(false)}
 var payload by remember(key){mutableStateOf("")}
 var more by remember{mutableStateOf(false)}
 val shape=RoundedCornerShape(20.dp)
 val glass=MaterialTheme.colorScheme.onSurface.copy(alpha=.07f)
 Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp)) {
  if(query.isBlank()||"QR".contains(query,true)) {
   Text(words.getString("plugins"),style=MaterialTheme.typography.titleMedium)
   Row(Modifier.fillMaxWidth().background(glass,shape).padding(10.dp),verticalAlignment=Alignment.CenterVertically) {
    Button({if(!installed){installed=true;prefs.edit().putBoolean(key,true).apply()};visible=!visible},Modifier.weight(1f)){
     Text(if(installed) "QR" else "+   QR")
    }
    if(installed) TextButton({installed=false;visible=false;payload="";prefs.edit().remove(key).apply()}){Text(state.text("Убрать","Remove"))}
   }
   if(visible && installed) {
    OutlinedTextField(payload,{if(it.toByteArray().size<=1500)payload=it},Modifier.fillMaxWidth(),label={Text("URL")})
    val image by produceState<ImageBitmap?>(null,payload){
     this.value=null
     if(payload.isNotEmpty()){
      delay(180)
      val input=payload
      this.value=withContext(Dispatchers.Default){qrImage(input)}
     }
    }
    image?.let{Image(it,"QR",Modifier.align(Alignment.CenterHorizontally).size(232.dp))}
   }
  }
  var allSites by remember{mutableStateOf(false)}
  val results=picks.filter{it.first.contains(query.trim(),true)}
  if(results.isNotEmpty()) Text(words.getString("sites"),style=MaterialTheme.typography.titleMedium)
  results.take(if(allSites||query.isNotBlank())results.size else 9).chunked(3).forEach{ group->
   Row(Modifier.fillMaxWidth()){
    group.forEach{(host,icon)->
     Column(Modifier.weight(1f).clickable{launch("https://"+host)}.padding(4.dp),horizontalAlignment=Alignment.CenterHorizontally){
      Image(icon,null,Modifier.size(88.dp).background(glass,RoundedCornerShape(16.dp)).padding(10.dp))
      Text(host,style=MaterialTheme.typography.labelSmall,maxLines=1)
     }
    }
    repeat(3-group.size){Spacer(Modifier.weight(1f))}
   }
  }
  if(query.isBlank()) TextButton({allSites=!allSites},Modifier.fillMaxWidth()){Text(if(allSites)"⌃" else "⌄  +"+(results.size-9))}
  RegionShelf(words,query,launch)
  if(query.isBlank()){
   Column(Modifier.fillMaxWidth().background(Brush.linearGradient(listOf(Color(0xff282357),Color(0xff14556e))),shape).padding(16.dp)){
    Text("0%",color=Color(0xff8ef3ce),style=MaterialTheme.typography.headlineLarge)
    Text(words.getString("fee"),color=Color.White,style=MaterialTheme.typography.titleMedium)
    Text(words.getString("desc"),color=Color.White)
    TextButton({more=!more}){Text(words.getString(if(more)"languageClose" else "more"),color=Color(0xff8ef3ce))}
    if(more) Text(words.getString("guide")+"\n\n"+words.getString("plan"),color=Color.White)
   }
  }
  Text(words.getString("mine"),style=MaterialTheme.typography.titleMedium)
 }
}

private data class Suggestion(val title:String,val url:String,val host:String,val paid:Boolean,val category:String,val description:String,val lang:String)

private fun regional(country:String):List<Suggestion> {
 val part=if(country=="*") "global" else country.lowercase(java.util.Locale.ROOT)
 val client=okhttp3.OkHttpClient.Builder().followRedirects(false).callTimeout(8,java.util.concurrent.TimeUnit.SECONDS).build()
 val req=okhttp3.Request.Builder().url("https://mouse.black/v1/accounts/recommendations/"+part).build()
 return client.newCall(req).execute().use { response ->
  check(response.code==200)
  val source=checkNotNull(response.body).source()
  check(!source.request(1100000L))
  val root=org.json.JSONObject(source.readUtf8())
  check(root.getString("country")==country && root.getString("scope") in listOf(country,"*"))
  val tiles=root.getJSONArray("tiles")
  (0 until tiles.length()).mapNotNull { i ->
   val row=tiles.getJSONObject(i)
   val text=row.getString("url")
   val uri=runCatching{java.net.URI(text)}.getOrNull() ?: return@mapNotNull null
   val host=uri.host?.lowercase(java.util.Locale.ROOT) ?: return@mapNotNull null
   if(uri.scheme!="https" || uri.userInfo!=null || uri.port != -1 || text.length>2048 ||
      !host.matches(Regex("[a-z0-9.-]+[.][a-z]{2,}")) || host.substringAfterLast('.') in listOf("local","internal","lan","localhost","home","onion","arpa")) return@mapNotNull null
   if (!row.getBoolean("partner")) return@mapNotNull null
   Suggestion(row.getString("label").take(64),text,host,row.getBoolean("partner"),row.optString("category"),row.optString("description").take(200),row.optString("descriptionLanguage"))
  }
 }
}

@Composable private fun RegionShelf(words:org.json.JSONObject,query:String,launch:(String)->Unit) {
 val country=java.util.Locale.getDefault().country.takeIf{it.matches(Regex("[A-Z]{2}"))} ?: "*"
 val scope=rememberCoroutineScope()
 var busy by remember{mutableStateOf(false)}
 var failed by remember{mutableStateOf(false)}
 var results by remember(country){mutableStateOf<List<Suggestion>?>(null)}
 var limit by remember(query){mutableIntStateOf(6)}
 Text(words.getString("notice"),style=MaterialTheme.typography.bodySmall)
 OutlinedButton(enabled=!busy,onClick={
  busy=true
  results=null
  scope.launch {
   try {
    results=withContext(Dispatchers.IO){ regional(country) }
    failed=false
   } catch(e:CancellationException){throw e}
   catch(e:Exception){failed=true}
   finally{busy=false}
  }
 }){Text((if(failed)"⚠ " else "")+words.getString("refresh")+" · "+country+(results?.let{" ("+it.size+")"} ?: ""))}
 val context=LocalContext.current
 val names=remember(words){org.json.JSONObject(context.assets.open("offerWords.json").bufferedReader().use{it.readText()}).optJSONObject(words.getString("code"))}
 fun category(t:Suggestion)=if(t.lang==words.getString("code").substringBefore("-")&&t.description.isNotBlank()) t.description else names?.optString(t.category,"").orEmpty()
 var preview by remember {mutableStateOf<Suggestion?>(null)}
 preview?.let { t ->
  AlertDialog(onDismissRequest={preview=null},title={Text(t.title)},text={Text(listOf(category(t),t.host,if(t.paid) words.getString("partner") else "").filter{it.isNotEmpty()}.joinToString("\n"))},confirmButton={TextButton({preview=null;launch(t.url)}){Text(t.host)}},dismissButton={TextButton({preview=null}){Text(words.getString("cancel"))}})
 }
 val matches=results.orEmpty().filter{(it.title+" "+it.host+" "+category(it)).contains(query.trim(),true)}
 matches.take(limit).forEach{tile->
  Surface(onClick={preview=tile},shape=RoundedCornerShape(16.dp),color=MaterialTheme.colorScheme.onSurface.copy(alpha=.07f)){
   Column(Modifier.fillMaxWidth().padding(12.dp)){
    Text(tile.title,style=MaterialTheme.typography.titleMedium)
    if(category(tile).isNotBlank())Text(category(tile),style=MaterialTheme.typography.bodyMedium)
    Text(tile.host+(if(tile.paid)" · "+words.getString("partner") else ""),style=MaterialTheme.typography.labelMedium)
   }
  }
 }
 if(matches.size>limit) TextButton({limit+=12},Modifier.fillMaxWidth()){Text("⌄  +"+minOf(matches.size-limit,12))}
}
