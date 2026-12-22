#ifdef TF_R6A1
-(void)sendCurrent:(NSMenuItem*)item {
    if(!state.ready||!currentKey||service.running||index<0||index>=files.count){[self notice:@"Open a local file first"];return;}
    NSString *expected=[shelf expected:currentKey];
    if(!expected){[self notice:@"Source unavailable"];return;}
    NSUInteger token=revision;
    NSMutableDictionary *choice=[@{@"sourceId":currentKey,@"cursor":@(state.time),@"defaultAudio":@NO,
        @"audioDelay":@(delayMs(YES)/1000.),@"subDelay":@(delayMs(NO)/1000.)} mutableCopy];
    NSDictionary *external=nil;
    for(NSString *type in @[@"audio",@"sub"]){
        int stream=selectedStream(type);
        choice[type]=NSNull.null;
        for(NSDictionary *row in trackRows([type isEqual:@"audio"])){
            if(![row[@"selected"] boolValue])continue;
#ifdef TF_R6A2
            if([type isEqual:@"sub"]&&[row[@"external"] boolValue]){
                external=tfCaption([row[@"id"] integerValue]);
                if(!external){[self notice:@"Reattach subtitles"];return;}
                choice[type]=@{@"id":row[@"id"]};continue;
            }
#endif
            if(stream<0||[row[@"external"] boolValue]){[self notice:@"Select internal tracks first"];return;}
            choice[type]=@{@"id":row[@"id"],@"index":@(stream)};
        }
    }
    NSString *text=@"";
    setValue(Pause,1);
    if(item.tag==1){
        NSAlert *prompt=[NSAlert new];prompt.messageText=@"Note at current position";
        NSTextField *field=[[NSTextField alloc]initWithFrame:NSMakeRect(0,0,320,26)];
        prompt.accessoryView=field;prompt.window.initialFirstResponder=field;
        [prompt addButtonWithTitle:@"Send to STUDIO"];[prompt addButtonWithTitle:@"Cancel"];
#ifdef TF_R6A2
        if(testing&&getenv("TF_R6_UI")){
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW,150*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
                if(NSApp.modalWindow==prompt.window){field.stringValue=@"TF test note";[prompt.buttons.firstObject performClick:nil];}
            });
        }
#endif
        if([prompt runModal]!=NSAlertFirstButtonReturn)return;
        text=[field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        if(!text.length||text.length>4096||revision!=token)return;
    }
    NSMenuItem *send=[NSMenuItem new];send.tag=4;
    send.representedObject=@{@"file":files[index],@"expected":expected,@"choice":choice,@"note":text,@"external":external?:NSNull.null};
    [self online:send];
}
#endif
