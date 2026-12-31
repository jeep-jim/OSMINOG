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
    LazyVGrid(columns:[GridItem(.adaptive(minimum:88),spacing:10)],spacing:16) {
     ForEach(Pick.all.filter{matches($0.host)},id:\.host){ pick in
      Button{if let u=LinkItem.parse(pick.host){open(u)}}label:{
       VStack {
        if let data=Data(base64Encoded:pick.png),let i=UIImage(data:data){
         Image(uiImage:i).resizable().scaledToFit().frame(width:34,height:34).padding(11).background(.thinMaterial,in:RoundedRectangle(cornerRadius:16))
        }
        Text(pick.host).font(.caption).lineLimit(1).minimumScaleFactor(0.75)
       }
      }.buttonStyle(.plain)
     }
    }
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