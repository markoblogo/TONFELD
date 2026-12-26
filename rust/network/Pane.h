#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface TFNetworkPane : NSObject<WKNavigationDelegate,WKScriptMessageHandler>
@property NSString *store;
@property (copy) void (^back)(void);
@property NSArray *saved;
@property BOOL ready;
@property NSString *preferences;
@property (copy) void (^passed)(void);
@property WKWebView *view;
@property NSString *link;
@property BOOL qa;
@end
@implementation TFNetworkPane

-(void)detach {
    [_view.configuration.userContentController removeAllScriptMessageHandlers];
    [_view stopLoading];[_view removeFromSuperview];_view=nil;
}
-(void)mount:(NSView*)host resources:(NSURL*)base {
    id old=_store?[NSArray arrayWithContentsOfFile:_store]:nil;
    _preferences=[_store.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"stream-tracks.plist"];
    _saved=[old isKindOfClass:NSArray.class]?old:@[];
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
    config.mediaTypesRequiringUserActionForPlayback=WKAudiovisualMediaTypeNone;
    if(_store)[config.userContentController addScriptMessageHandler:self name:@"streams"];
    if(_qa)[config.userContentController addScriptMessageHandler:self name:@"probe"];
    _view=[[WKWebView alloc]initWithFrame:host.bounds configuration:config];
    _view.navigationDelegate=self;_view.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    [host addSubview:_view];

    NSString *(^read)(NSString*)=^NSString*(NSString *file){
        return [NSString stringWithContentsOfURL:[base URLByAppendingPathComponent:file] encoding:NSUTF8StringEncoding error:nil];
    };
    for(NSString *file in @[@"shaka.js",@"player.js"]){
        WKUserScript *script=[[WKUserScript alloc]initWithSource:read(file) injectionTime:WKUserScriptInjectionTimeAtDocumentEnd forMainFrameOnly:YES];
        [config.userContentController addUserScript:script];
    }
    NSString *html=[read(@"index.html") stringByReplacingOccurrencesOfString:@"__TOKEN__" withString:NSUUID.UUID.UUIDString];
    html=[html stringByReplacingOccurrencesOfString:@"__STYLE__" withString:read(@"style.css")];
    // WebKit requires a non-opaque origin for blob-backed MediaSource.
    // The local document never binds or requests a port.
    [_view loadHTMLString:html baseURL:[NSURL URLWithString:@"http://127.0.0.1:1/"]];
}
-(void)webView:(WKWebView*)w decidePolicyForNavigationAction:(WKNavigationAction*)a decisionHandler:(void(^)(WKNavigationActionPolicy))done{
    BOOL ok=a.targetFrame.mainFrame&&[a.request.URL.absoluteString isEqual:@"http://127.0.0.1:1/"];

    done(ok?WKNavigationActionPolicyAllow:WKNavigationActionPolicyCancel);
}
-(void)receive:(NSString*)url {
    _link=url;
    if(_ready)[_view callAsyncJavaScript:@"window.handoff(url)" arguments:@{@"url":url} inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
}
-(void)webView:(WKWebView*)w didFinishNavigation:(WKNavigation*)n{

    _ready=YES;
    NSDictionary *prefs=_preferences?[NSDictionary dictionaryWithContentsOfFile:_preferences]:nil;
    [w callAsyncJavaScript:@"return window.start(link,qa,saved,prefs,relay)" arguments:@{@"prefs":prefs?:@{},@"relay":@(getenv("TF047I_CHECK")!=NULL),@"link":_link,@"qa":@(_qa),@"saved":_saved} inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id out,NSError *error){if(error&&self.qa){fprintf(stderr,"JS error %s\n",error.localizedDescription.UTF8String);exit(3);}}];
}
-(void)userContentController:(WKUserContentController*)c didReceiveScriptMessage:(WKScriptMessage*)m{
    if(m.webView!=_view||!m.frameInfo.mainFrame)return;
    if([m.name isEqual:@"streams"]){
        if([m.body isKindOfClass:NSDictionary.class]){
            NSString *key=m.body[@"url"],*value=m.body[@"value"];
            if(![key isKindOfClass:NSString.class]||![_saved containsObject:key]||![value isKindOfClass:NSString.class]||value.length>4096)return;
            NSMutableDictionary *prefs=[NSMutableDictionary dictionaryWithContentsOfFile:_preferences]?:[NSMutableDictionary new];
            prefs[key]=value;
            if(![prefs writeToFile:_preferences atomically:YES])[_view evaluateJavaScript:@"status('SAVE FAILED')" completionHandler:nil];
            return;
        }
        if([m.body isEqual:@"back"]){if(_back)_back();return;}
        if(![m.body isKindOfClass:NSString.class]||[m.body length]>2048)return;
        NSURLComponents *u=[NSURLComponents componentsWithString:m.body];
        BOOL local=[u.scheme isEqual:@"http"]&&[@[@"localhost",@"127.0.0.1"] containsObject:u.host];
        if(!u.host.length||(!local&&![u.scheme isEqual:@"https"])||u.user||u.password||u.query||u.fragment)return;
        NSMutableArray *next=[_saved mutableCopy];
        if([next containsObject:m.body])[next removeObject:m.body];
        else {if(next.count>=20){[_view evaluateJavaScript:@"status('20 SAVED · REMOVE ONE')" completionHandler:nil];return;}[next insertObject:m.body atIndex:0];}
        if(![next writeToFile:_store atomically:YES]){[_view evaluateJavaScript:@"status('SAVE FAILED')" completionHandler:nil];return;}
        if(![next containsObject:m.body]){
            NSMutableDictionary *prefs=[NSMutableDictionary dictionaryWithContentsOfFile:_preferences];
            [prefs removeObjectForKey:m.body];[prefs writeToFile:_preferences atomically:YES];
        }
        _saved=next;
        [_view callAsyncJavaScript:@"window.listStreams(items)" arguments:@{@"items":next} inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
        return;
    }
    if(!_qa||!m.frameInfo.mainFrame||![m.body isKindOfClass:NSString.class])return;
    fprintf(stderr,"%s\n",[m.body UTF8String]);
    if([m.body hasPrefix:@"PASS "]) {if(_passed)_passed();else [NSApp terminate:nil];}
    if([m.body hasPrefix:@"FAIL "]) exit(1);
}
@end
