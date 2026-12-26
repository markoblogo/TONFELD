-(void)closeNetwork {
    if(!networkPane)return;
    [networkPane detach];networkPane=nil;
    [window makeFirstResponder:nil];
    if(networkMini&&!self.full&&!compact)[self mini];
}
-(void)networkStream:(id)sender {
    if(networkPane){[networkPane.view evaluateJavaScript:@"document.querySelector('#url').select()" completionHandler:nil];return;}
    if(service.running){[self notice:@"Close active source first"];return;}
    if(!board.hidden)[self hideShelf];
    if(floatingVideo)[self leavePip];
    if(!reading.hidden)[self closeBook:nil];
    networkMini=compact;if(compact)[self mini];
    if(snapshot().ready)setValue(Pause,1);
    networkPane=[TFNetworkPane new];
    networkPane.store=[networkDir stringByAppendingPathComponent:@"streams.plist"];
    networkPane.link=@"";
    __weak Shell *owner=self;
    networkPane.back=^{[owner closeNetwork];};
    networkPane.qa=getenv("TF047H_CHECK")!=NULL||getenv("TF047I_CHECK")!=NULL;
    static BOOL received;
    if(!received&&(networkPane.qa||[NSProcessInfo.processInfo.arguments containsObject:@"--network-stdin"])){
        received=YES;
        NSData *bytes=[NSFileHandle.fileHandleWithStandardInput readDataOfLength:8193];
        if(bytes.length<=8192)networkPane.link=[[NSString alloc]initWithData:bytes encoding:NSUTF8StringEncoding]?:@"";
    }
    NSURL *base=[NSBundle.mainBundle.bundleURL URLByAppendingPathComponent:@"Contents/Helpers/TONFELD Network.app/Contents/Resources"];
    [networkPane mount:window.contentView resources:base];
    [window makeFirstResponder:networkPane.view];
    if(getenv("TF047I_CHECK")){
        fprintf(stderr,"OWNER %d %ld\n",getpid(),(long)window.windowNumber);
        networkPane.passed=^{fprintf(stderr,"PLAYED\n");};
    }else if(networkPane.qa){
        if(networkPane.view.window!=window)exit(6);
        fprintf(stderr,"EMBEDDED PLAYER\n");
        networkPane.passed=^{
            Shell *shell=owner;
            [shell closeNetwork];
            if(shell->networkPane||shell->compact!=shell->networkMini)exit(7);
            fprintf(stderr,"RETURN PLAYER\n");
            [NSApp terminate:nil];
        };
    }
}
