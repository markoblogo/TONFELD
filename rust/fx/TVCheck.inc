// Only called in the QA suite. Check persistent first-party markers in fresh processes.
static void sessionProbe(NSInteger n,BOOL write){
    if(n==1 && write)[tvDefaults() setObject:NSUUID.UUID.UUIDString forKey:@"run"];
    if(n==4){
        NSLog(@"PROFILE_TEST PASS");
        [NSApp terminate:nil];return;
    }
    WKWebsiteDataStore *store=channelStore(n);
    NSString *value=[NSString stringWithFormat:@"test-%ld-%@",(long)n,[tvDefaults() stringForKey:@"run"]];
    void (^check)(void)=^{
        [store.httpCookieStore getAllCookies:^(NSArray<NSHTTPCookie*> *cookies){
            int count=0;
            for(NSHTTPCookie *c in cookies)if([c.domain hasSuffix:@"tv.invalid"]&&[c.name isEqual:@"probe"]){
                if(![c.value isEqual:value])exit(11);
                count++;
            }
            if(count!=1)exit(12);
            NSLog(@"QA channel %ld isolated marker OK",(long)n);
            sessionProbe(n+1,write);
        }];
    };
    if(!write){check();return;}
    NSHTTPCookie *cookie=[NSHTTPCookie cookieWithProperties:@{NSHTTPCookieName:@"probe",NSHTTPCookieValue:value,
       NSHTTPCookieDomain:@"tv.invalid",NSHTTPCookiePath:@"/",NSHTTPCookieSecure:@"TRUE",
       NSHTTPCookieExpires:[NSDate dateWithTimeIntervalSinceNow:3600]}];
    [store.httpCookieStore setCookie:cookie completionHandler:check];
}
