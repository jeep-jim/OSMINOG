import SwiftUI
import WebKit

@main struct MouseHomeApp: App {
    var body: some Scene { WindowGroup { Home() } }
}

struct LinkItem: Codable, Identifiable, Hashable {
    var id = UUID()
    let address: URL
    var title: String { address.host ?? "Mouse" }
    static func parse(_ input: String) -> URL? {
        let s = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty, s.count < 2049, !s.contains(" "), !s.contains("\\"),
              let u = URL(string: s.contains("://") ? s : "https://" + s),
              u.scheme?.lowercased() == "https", let host = u.host, host.contains("."),
              u.user == nil, u.password == nil else { return nil }
        return u
    }
}

struct Library: Codable {
    var rooms = Array(repeating: [LinkItem](), count: 5)
    var apps: [LinkItem] = []
}

struct Home: View {
    @AppStorage("mouse.library.v1") var data = Data()
    @AppStorage("mouse.language") var language = ""
    @State var library = Library()
    @State var room = 0
    @State var input = ""
    @State var query = ""
    @State var active: LinkItem?
    @State var editing = false
    @State var problem = ""
    @FocusState var focus: Bool
    func t(_ ru:String,_ en:String) -> String { language == "ru" ? ru : en }
    let cols = Array(repeating: GridItem(.flexible(), spacing: 10), count: 3)
    var body: some View {
        Group {
            if language.isEmpty {
                VStack(spacing:24) {
                    Image(systemName:"house.fill").font(.system(size:52)).foregroundStyle(.indigo)
                    Text("Mouse").font(.largeTitle.bold())
                    Button("Русский") { language="ru" }.buttonStyle(.borderedProminent)
                    Button("English") { language="en" }.buttonStyle(.borderedProminent)
                }
            } else {
                ScrollViewReader { scroll in
                    VStack(spacing:12) {
                        HStack {
                            Label("Mouse",systemImage:"house.fill").font(.title2.bold())
                            Spacer()
                            Button { language="" } label: { Image(systemName:"globe") }.accessibilityLabel(t("Язык","Language"))
                        }
                        Picker(t("Комната","Room"),selection:$room) {
                            ForEach(0..<5,id:\.self) { i in Text("\(i+1)").tag(i) }
                        }.pickerStyle(.segmented).onChange(of:room) { _ in focus=false;query="";scroll.scrollTo("windows",anchor:.top) }
                        ScrollView {
                            LazyVGrid(columns:cols,spacing:10) {
                                ForEach(0..<12,id:\.self) { i in slot(i) }
                            }.id("windows")
                            VStack(alignment:.leading,spacing:14) {
                                Label("Mouse Store",systemImage:"puzzlepiece.extension.fill").font(.title2.bold())
                                TextField(t("Поиск по сайту","Search sites"),text:$query).textFieldStyle(.roundedBorder)
                                Button(t("Добавить сайт","Add a site")) { editing=true }.buttonStyle(.borderedProminent)
                                ForEach(library.apps.filter { query.isEmpty || $0.title.localizedCaseInsensitiveContains(query) }) { app in
                                    HStack {
                                        Button { launch(app.address) } label: { Label(app.title,systemImage:"globe").lineLimit(1) }
                                        Spacer()
                                        ShareLink(item:app.address)
                                        Button(role:.destructive) { library.apps.removeAll{$0.id==app.id} } label:{Image(systemName:"trash")}
                                    }.padding().background(.thinMaterial,in:RoundedRectangle(cornerRadius:18))
                                }
                                Text(t("Для ярлыка открой сайт в Safari, нажми «Поделиться» и «На экран Домой».","For a shortcut, open the site in Safari, tap Share, then Add to Home Screen.")).font(.footnote)
                            }.padding(.vertical,20).frame(maxWidth:.infinity,alignment:.leading).id("store")
                        }
                        HStack {
                            Button { focus=false;withAnimation{scroll.scrollTo("store",anchor:.top)} } label:{
                                Image(systemName:"puzzlepiece.extension.fill").font(.title2).frame(width:44,height:44).background(.thinMaterial,in:Circle())
                            }.accessibilityLabel("Mouse Store")
                            TextField(t("Адрес сайта","Website address"),text:$input).focused($focus).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled().onSubmit{submit()}.padding(12).background(.regularMaterial,in:Capsule())
                            Button {submit()} label:{Image(systemName:"arrow.right.circle.fill").font(.title)}
                        }
                    }.padding(.horizontal).padding(.bottom,6)
                }
            }
        }
        .background(LinearGradient(colors:[.pink.opacity(0.09),.indigo.opacity(0.19)],startPoint:.topLeading,endPoint:.bottomTrailing).ignoresSafeArea())
        .onAppear { if let saved=try? JSONDecoder().decode(Library.self,from:data),saved.rooms.count==5 {library=saved} }
        .onChange(of:library.rooms) { _ in save() }.onChange(of:library.apps) { _ in save() }
        .fullScreenCover(item:$active) { item in Player(item:item,ru:language=="ru",pin:{add(item.address)}) }
        .alert(t("Добавить сайт","Add a site"),isPresented:$editing) {
            TextField("https://",text:$input).textInputAutocapitalization(.never)
            Button(t("Добавить","Add")){if let url=LinkItem.parse(input){add(url);input=""}else{problem=t("Проверь адрес HTTPS","Check the HTTPS address")}}
            Button(t("Отмена","Cancel"),role:.cancel){}
        }
        .alert("Mouse",isPresented:Binding(get:{!problem.isEmpty},set:{if !$0{problem=""}})) { Button("OK"){} } message:{Text(problem)}
    }
    func save(){if let d=try? JSONEncoder().encode(library){data=d}}
    func add(_ url:URL){if !library.apps.contains(where:{$0.address==url}){library.apps.append(LinkItem(address:url))}}
    func submit(){guard let url=LinkItem.parse(input) else{problem=t("Проверь адрес HTTPS","Check the HTTPS address");return};input="";launch(url)}
    func launch(_ url:URL){
        if let existing=library.rooms[room].first(where:{$0.address==url}){active=existing;return}
        guard library.rooms[room].count<12 else{problem=t("Удерживай плитку, чтобы закрыть окно.","Hold a tile to close a window.");return}
        let item=LinkItem(address:url);library.rooms[room].append(item);active=item
    }
    @ViewBuilder func slot(_ i:Int)->some View{
        let item=library.rooms[room].indices.contains(i) ? library.rooms[room][i] : nil
        Button { if let item {active=item} else {focus=true} } label:{
            VStack(spacing:10){
                Image(systemName:item==nil ? "plus" : "globe").font(.title2)
                Text(item?.title ?? t("Окно","Window")).font(.caption).lineLimit(1)
            }.frame(maxWidth:.infinity,minHeight:108).background(.thinMaterial,in:RoundedRectangle(cornerRadius:18))
        }.contextMenu {
            if let item {
                Button("Mouse Store"){add(item.address)}
                Button(t("Закрыть","Close"),role:.destructive){library.rooms[room].removeAll{$0.id==item.id}}
            }
        }
    }
}
struct Player:View {
    let item:LinkItem
    let ru:Bool
    let pin:()->Void
    @Environment(\.dismiss) var dismiss
    @State private var web=WKWebView()
    @State private var pinned=false
    @State private var current:URL?
    var body: some View {
        VStack(spacing:0) {
            HStack {
                Button {dismiss()} label:{Image(systemName:"house")}
                Button {web.goBack()} label:{Image(systemName:"chevron.left")}
                Text(current?.host ?? item.title).lineLimit(1).font(.caption)
                Spacer()
                Button {pin();pinned=true} label:{Image(systemName:pinned ? "star.fill" : "star")}
                Link(destination:current ?? item.address){Image(systemName:"safari")}
                ShareLink(item:current ?? item.address)
            }.padding()
            Web(web:web,url:item.address).onReceive(web.publisher(for: \.url)){ current = $0?.scheme == "https" ? $0 : nil }
        }
    }
}
struct Web:UIViewRepresentable {
    let web:WKWebView
    let url:URL
    func makeUIView(context:Context)->WKWebView { web.allowsBackForwardNavigationGestures=true;web.load(URLRequest(url:url));return web }
    func updateUIView(_ view:WKWebView,context:Context){}
}
