import SwiftUI
import WebKit

struct OwnerView:UIViewRepresentable {
 let language:String
 final class Bridge:NSObject,WKScriptMessageHandlerWithReply,WKNavigationDelegate,URLSessionTaskDelegate {
  func urlSession(_ session:URLSession, task:URLSessionTask, willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void){completionHandler(nil)}
  func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
    decisionHandler(action.navigationType == .other && (action.request.url?.host == "owner.mouse.invalid" || action.request.url?.absoluteString == "about:blank") ? .allow : .cancel)
  }
  func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping (Any?,String?)->Void){
   guard message.frameInfo.isMainFrame,let q=message.body as? [String:String],let path=q["path"],path.range(of:"^(challenge|control/(login|renew|logout|overview|user|operate|regions|recommendations/(global|[a-z]{2})))$",options:.regularExpression) != nil,let method=q["method"],["GET","POST","PUT"].contains(method),let url=URL(string:"https://mouse.black/v1/accounts/"+path) else{replyHandler(nil,"Mouse ID");return}
   var req=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:35)
   req.httpMethod=method
   if let auth=q["authorization"],!auth.isEmpty{req.setValue(auth,forHTTPHeaderField:"Authorization")}
   if method != "GET"{req.httpBody=q["payload"]?.data(using:.utf8);req.setValue("application/json",forHTTPHeaderField:"Content-Type")}
   let session=URLSession(configuration:.ephemeral,delegate:self,delegateQueue:.main)
   session.dataTask(with:req){data,response,_ in
      replyHandler(["status":(response as? HTTPURLResponse)?.statusCode ?? 0,"data":String(data:data ?? Data(),encoding:.utf8) ?? ""] as [String:Any],nil)
   }.resume()
   session.finishTasksAndInvalidate()
  }
 }
 func makeCoordinator()->Bridge{Bridge()}
 func makeUIView(context:Context)->WKWebView{
   let cfg=WKWebViewConfiguration()
   cfg.websiteDataStore = .nonPersistent()
   cfg.userContentController.addScriptMessageHandler(context.coordinator,contentWorld:.page,name:"mouseOwner")
   let view=WKWebView(frame:.zero,configuration:cfg)
   view.navigationDelegate=context.coordinator
   if let url=Bundle.main.url(forResource:"owner",withExtension:"html"),let html=try? String(contentsOf:url,encoding:.utf8){
     let lang=language.range(of:"^[a-zA-Z-]{2,12}$", options:.regularExpression) == nil ? "en" : language
     view.loadHTMLString(html.replacingOccurrences(of:"MOUSE_DEVICE_LANGUAGE",with:lang),baseURL:URL(string:"https://owner.mouse.invalid/"))
   }
   return view
 }
 func updateUIView(_ view:WKWebView,context:Context){}
}