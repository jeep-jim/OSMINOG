import SwiftUI
struct Words: Decodable {
 let homeLabel,partner,refresh,notice,plugins,mine,sites,more,fee,desc,plan,guide,remove:String
 let code,name,dir,languageLabel,languageSearch,languageNoResults,languageClose,room,window,search,addSite,add,cancel,shortcut,invalid,full:String
 static let all:[Words] = {
  guard let url=Bundle.main.url(forResource:"words",withExtension:"json"), let data=try? Data(contentsOf:url), let words=try? JSONDecoder().decode([Words].self,from:data), words.count==72 else { preconditionFailure("words.json") }
  return words
 }()
 static func best(_ code:String)->Words {
  let tag=code.isEmpty ? (Locale.preferredLanguages.first ?? "en") : code
  let match=all.filter{tag==$0.code || tag.hasPrefix($0.code+"-")}.max{$0.code.count<$1.code.count}
  return match ?? all.first{$0.code.split(separator:"-").first==tag.split(separator:"-").first} ?? all[1]
 }
}
struct ChooseLanguage:View {
 let words:Words
 @Binding var language:String
 @State private var filter=""
 var body:some View {
  VStack {
   TextField(words.languageSearch,text:$filter).textFieldStyle(.roundedBorder).padding(.horizontal)
   let choices=Words.all.filter{filter.isEmpty || $0.name.localizedCaseInsensitiveContains(filter) || $0.code.localizedCaseInsensitiveContains(filter) || (Locale.current.localizedString(forIdentifier:$0.code) ?? "").localizedCaseInsensitiveContains(filter)}
   if choices.isEmpty { Text(words.languageNoResults) }
   List(choices,id:\.code){ entry in
    Button(entry.name){language=entry.code}.environment(\.layoutDirection,entry.dir=="rtl" ? .rightToLeft : .leftToRight)
   }
  }
 }
}