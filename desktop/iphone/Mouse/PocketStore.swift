import SwiftUI
import CoreImage.CIFilterBuiltins

private struct Pick: Decodable {
 let host,png:String
 static let all:[Pick] = {
    guard let url=Bundle.main.url(forResource:"picks",withExtension:"json"),let data=try? Data(contentsOf:url) else{return []}
    return (try? JSONDecoder().decode([Pick].self,from:data)) ?? []
 }()
}
struct PocketStore:View {
 let words:Words
 @Binding var apps:[LinkItem]
 @Binding var editing:Bool
 let open:(URL)->Void
 @State private var filter=""
 @State private var allSites=false
 @State private var qr=false
 @State private var payload=""
 @State private var expanded=false
 @State private var pending:LinkItem?
 @AppStorage("mouse.qr.enabled") private var installed=false
 var body:some View {
  ScrollView {
   VStack(alignment:.leading,spacing:18) {
    HStack {
     Label("Mouse Store",systemImage:"puzzlepiece.extension.fill").font(.title2.bold())
     Spacer()
     Button{editing=true}label:{Image(systemName:"plus.circle.fill").font(.title)}.accessibilityLabel(words.addSite)
    }
    TextField(words.search,text:$filter).textFieldStyle(.roundedBorder)
    if filter.isEmpty {
     Text(words.plugins).font(.headline)
     HStack(spacing:14) {
      Image(systemName:"qrcode").font(.largeTitle).padding(10).background(.white,in:RoundedRectangle(cornerRadius:14)).foregroundStyle(.indigo)
      Button("QR"){installed=true;qr=true}.font(.headline)
      Spacer()
      if installed {
       Button(role:.destructive){installed=false;qr=false;payload=""}label:{Image(systemName:"trash").frame(width:44,height:44)}
      } else { Button(words.add){installed=true;qr=true}.buttonStyle(.borderedProminent) }
     }.padding(12).background(.thinMaterial,in:RoundedRectangle(cornerRadius:20))
     if qr && installed {
      TextField("URL",text:$payload).textInputAutocapitalization(.never).autocorrectionDisabled().textFieldStyle(.roundedBorder)
      if !payload.isEmpty {
       if let image=code { Image(uiImage:image).interpolation(.none).resizable().scaledToFit().frame(maxWidth:230).padding().background(.white).frame(maxWidth:.infinity) }
       else {Text(words.invalid)}
      }
     }
    }
    if apps.isEmpty && filter.isEmpty {Button(words.addSite){editing=true}.buttonStyle(.bordered)}
    if !apps.isEmpty { Text(words.mine).font(.headline) }
    ForEach(apps.filter{matches($0.title)}) { app in
     HStack {
      Button{open(app.address)}label:{Label(app.title,systemImage:"globe").lineLimit(1)}
      Spacer()
      ShareLink(item:app.address)
      Button(role:.destructive){pending=app}label:{Image(systemName:"trash").frame(width:44,height:44)}
     }.padding(.horizontal).background(.thinMaterial,in:RoundedRectangle(cornerRadius:16))
    }
    Text(words.sites).font(.headline)
    LazyVGrid(columns:[GridItem(.adaptive(minimum:116),spacing:10)],spacing:16) {
     ForEach(Array(Pick.all.filter{matches($0.host)}.prefix(allSites || !filter.isEmpty ? Pick.all.count : 9)),id:\.host){ pick in
      Button{if let u=LinkItem.parse(pick.host){open(u)}}label:{
       VStack {
        if let data=Data(base64Encoded:pick.png),let i=UIImage(data:data){
         Image(uiImage:i).resizable().scaledToFit().frame(width:72,height:72).padding(11).background(.thinMaterial,in:RoundedRectangle(cornerRadius:16))
        }
        Text(pick.host).font(.caption).lineLimit(1).minimumScaleFactor(0.75)
       }
      }.buttonStyle(.plain)
     }
    }
    if filter.isEmpty {Button {allSites.toggle()} label:{Image(systemName:allSites ? "chevron.up" : "chevron.down").frame(maxWidth:.infinity,minHeight:44)}}
    RegionShelf(words:words,filter:filter,open:open)
    if filter.isEmpty {
     VStack(alignment:.leading,spacing:10) {
      HStack {Text("0%").font(.largeTitle.bold()).foregroundStyle(.mint); Text(words.fee).bold()}
      Text(words.desc)
      DisclosureGroup(words.more,isExpanded:$expanded){Text(words.guide+"\n\n"+words.plan).padding(.top,8)}.tint(.white)
     }.foregroundStyle(.white).padding(18).background(LinearGradient(colors:[Color(red:0.12,green:0.14,blue:0.38),Color(red:0.17,green:0.31,blue:0.55)],startPoint:.topLeading,endPoint:.bottomTrailing),in:RoundedRectangle(cornerRadius:22))
     Label(words.shortcut,systemImage:"plus.app").font(.footnote)
    }
   }.padding(.vertical)
  }.confirmationDialog(pending?.title ?? "",isPresented:Binding(get:{pending != nil},set:{if !$0{pending=nil}}),titleVisibility:.visible,presenting:pending){item in
   Button(role:.destructive){apps.removeAll{$0.id==item.id}}label:{Label(words.remove,systemImage:"trash")}
   Button(words.cancel,role:.cancel){}
  }
 }
 func matches(_ s:String)->Bool {filter.isEmpty || s.localizedCaseInsensitiveContains(filter)}
 var code:UIImage? {
  guard payload.utf8.count<=1500 else{return nil}
  let f=CIFilter.qrCodeGenerator()
  f.message=Data(payload.utf8)
  guard let result=f.outputImage,let cg=CIContext().createCGImage(result,from:result.extent) else{return nil}
  return UIImage(cgImage:cg)
 }
}
private struct RegionFeed:Decodable {
 struct Tile:Decodable,Identifiable {
  let id,label,url:String
  let partner:Bool
  let category,description,descriptionLanguage:String?
  var target:URL? {
   guard url.hasPrefix("https://"),let u=LinkItem.parse(url),let host=u.host,u.port==nil,
    host.range(of:"^[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$",options:.regularExpression) != nil,
    !["local","internal","lan","localhost","home","onion","arpa"].contains(String(host.split(separator:".").last ?? "").lowercased()) else{return nil}
   return u
  }
 }
 let country,scope:String
 let tiles:[Tile]
}
private struct RegionShelf:View {
 let words:Words
 let filter:String
 let open:(URL)->Void
 @State private var busy=false
 @State private var failed=false
 @State private var preview:RegionFeed.Tile?
 private static let categories:[String:[String:String]] = {
  guard let u=Bundle.main.url(forResource:"offerWords",withExtension:"json"),let d=try? Data(contentsOf:u) else{return [:]}
  return (try? JSONDecoder().decode([String:[String:String]].self,from:d)) ?? [:]
 }()
 private func category(_ t:RegionFeed.Tile)->String{if let text=t.description,!text.isEmpty,let lang=t.descriptionLanguage,lang==String(words.code.prefix(while:{$0 != "-"})){return String(text.prefix(200))};return Self.categories[words.code]?[t.category ?? ""] ?? ""}
 @State private var tiles:[RegionFeed.Tile]=[]
 @State private var expanded=false
 @State private var loaded=false
 let country=Locale.current.region?.identifier.uppercased() ?? "*"
 var body:some View {
  VStack(alignment:.leading,spacing:8) {
   Text(words.notice).font(.footnote).foregroundStyle(.secondary)
   Button {
    busy=true
    Task {await fetch()}
   } label:{
    HStack {
     if busy { ProgressView() } else {Image(systemName:failed ? "exclamationmark.arrow.circlepath" : "arrow.clockwise")}
     Text(words.refresh+" · "+country)
     if loaded && !failed {Text("(\(tiles.count))")}
    }
   }.disabled(busy)
   let hits=tiles.filter{filter.isEmpty || ($0.label+" "+category($0)+" "+($0.target?.host ?? "")).localizedCaseInsensitiveContains(filter)}
   ForEach(Array(hits.prefix(expanded ? hits.count : 6))) {tile in
    if let url=tile.target {
     Button {preview=tile}label:{
      HStack {
       Image(systemName:"globe")
       VStack(alignment:.leading){Text(verbatim:tile.label).bold();if !category(tile).isEmpty {Text(verbatim:category(tile)).font(.subheadline)};Text(verbatim:url.host ?? "").font(.caption)}
       Spacer()
       if tile.partner {Text(words.partner).font(.caption)}
       Image(systemName:"arrow.up.right")
      }.padding(12).background(.thinMaterial,in:RoundedRectangle(cornerRadius:15))
     }.buttonStyle(.plain)
    }
   }
   if hits.count>6 {Button {expanded.toggle()} label:{Image(systemName:expanded ? "chevron.up" : "chevron.down").frame(maxWidth:.infinity,minHeight:44)}}
  }.sheet(item:$preview){ tile in
   VStack(spacing:16) {
    Text(verbatim:tile.label).font(.headline)
    Text(verbatim:category(tile))
    if tile.partner {Text(words.partner)}
    if let url=tile.target {Button(url.host ?? tile.label){preview=nil;open(url)}.buttonStyle(.borderedProminent)}
    Button(words.cancel){preview=nil}
   }.padding().presentationDetents([.medium,.large])
  }
 }
 @MainActor func fetch() async {
  defer{busy=false}
  failed=true
  tiles=[]
  let part=country.range(of:"^[A-Z]{2}$",options:.regularExpression) != nil ? country.lowercased() : "global"
  guard let url=URL(string:"https://mouse.black/v1/accounts/recommendations/"+part) else{return}
  let session=URLSession(configuration:.ephemeral)
  defer{session.invalidateAndCancel()}
  do {
   let (data,response)=try await session.data(for:URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:8))
   guard response.url==url,(response as? HTTPURLResponse)?.statusCode==200,data.count<1100000 else{return}
   let feed=try JSONDecoder().decode(RegionFeed.self,from:data)
   guard feed.country==country,(feed.scope==country || feed.scope=="*"),Set(feed.tiles.map(\.id)).count==feed.tiles.count else{return}
   tiles=feed.tiles.filter{$0.partner && $0.label.count<=64 && $0.target != nil}
   loaded=true
   failed=false
  } catch {}
 }
}
