-(NSString*)currentChannel{
    if(channel>=1&&channel<=3)return sites()[channel];
    return channel>=10?streams[channel-10]:@"";
}
-(void)updateStar{
    star.enabled=saveable(self.currentChannel);
    star.title=[savedChannels() containsObject:self.currentChannel]?@"★":@"☆";
    star.toolTip=star.enabled?@"Add or remove channel":@"Choose a channel without URL parameters";
}
-(void)favorites:(NSControl*)sender{
    NSMenu *m=[NSMenu new];
    for(NSString *s in savedChannels()){
        NSInteger idx=[sites() indexOfObject:s];
        NSURL *url=[NSURL URLWithString:s];
        NSString *name=idx!=NSNotFound?@[@"",@"YouTube",@"Netflix",@"Rezka UA"][idx]:
          [s isEqual:streams[0]]?@"DW · LIVE":[s isEqual:demo]?@"Apple HLS":
          [NSString stringWithFormat:@"%@ · %@",url.host,url.lastPathComponent];
        NSMenuItem *item=[m addItemWithTitle:name action:@selector(openSaved:) keyEquivalent:@""];
        item.target=self;item.representedObject=s;
        if([s isEqual:self.currentChannel])item.state=NSControlStateValueOn;
    }
    if(!m.numberOfItems)[m addItemWithTitle:@"Use ☆ to add a channel" action:nil keyEquivalent:@""];
    [m popUpMenuPositioningItem:nil atLocation:NSMakePoint(0,sender.bounds.size.height) inView:sender];
}
-(void)openSaved:(NSMenuItem*)item{
    NSString *s=item.representedObject;
    if(!saveable(s))return;
    NSInteger i=[sites() indexOfObject:s];
    if(i!=NSNotFound){[self select:i];return;}
    if(![streams containsObject:s])[streams addObject:s];
    [self select:10+[streams indexOfObject:s]];
}
-(void)webView:(WKWebView*)v decidePolicyForNavigationAction:(WKNavigationAction*)a decisionHandler:(void (^)(WKNavigationActionPolicy))reply{
    NSURL *url=a.request.URL;
    if(a.targetFrame&&!a.targetFrame.mainFrame){reply(WKNavigationActionPolicyAllow);return;}
    BOOL https=[url.scheme.lowercaseString isEqual:@"https"]&&!url.user&&!url.password;
    if(!a.targetFrame){
        reply(WKNavigationActionPolicyCancel);
        if(https&&a.navigationType==WKNavigationTypeLinkActivated&&([url.host isEqual:v.URL.host]||(channel==1&&[url.host isEqual:@"accounts.google.com"]&&[v.URL.host isEqual:@"www.youtube.com"])))[v loadRequest:a.request];
        return;
    }
    reply(https?WKNavigationActionPolicyAllow:WKNavigationActionPolicyCancel);
}
-(void)webViewWebContentProcessDidTerminate:(WKWebView*)v{
    if(v==web)time.stringValue=@"RELOAD CHANNEL";
}
