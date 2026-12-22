static NSString *readCaption(NSURL *url){
    NSString *ext=url.pathExtension.lowercaseString;
    if(!url.isFileURL||![@[@"srt",@"vtt"] containsObject:ext])return nil;
    int fd=open(url.fileSystemRepresentation,O_RDONLY|O_NOFOLLOW|O_NONBLOCK|O_CLOEXEC);
    if(fd<0)return nil;
    @try {
        struct stat st;
        if(fstat(fd,&st)||!S_ISREG(st.st_mode)||st.st_size<=0||st.st_size>2097152)return nil;
        NSMutableData *data=[NSMutableData dataWithLength:st.st_size+1];
        size_t used=0;
        while(used<data.length){
            ssize_t n=read(fd,(char*)data.mutableBytes+used,data.length-used);
            if(n<0&&errno==EINTR)continue;
            if(n<0)return nil;
            if(!n)break;
            used+=n;
        }
        if(used!=st.st_size||memchr(data.bytes,0,used))return nil;
        NSString *s=[[NSString alloc]initWithBytes:data.bytes length:used encoding:NSUTF8StringEncoding];
        if(!s.length)return nil;
        if([s characterAtIndex:0]==0xfeff)s=[s substringFromIndex:1];
        s=[[s stringByReplacingOccurrencesOfString:@"\r\n" withString:@"\n"] stringByReplacingOccurrencesOfString:@"\r" withString:@"\n"];
        NSString *prefix=[ext isEqual:@"vtt"]?@"^WEBVTT([ \t].*)?\n":@"^([0-9]+[ \t]*\n)?[0-9]+:[0-9]{2}:[0-9]{2}[,.]";
        if([s rangeOfString:prefix options:NSRegularExpressionSearch].location==NSNotFound)return nil;
        NSString *stamp=@"([0-9]+:)?[0-9]{2}:[0-9]{2}[.,][0-9]{3}";
        NSString *cue=[NSString stringWithFormat:@"(?m)^%@[ \t]+-->[ \t]+%@",stamp,stamp];
        if([s rangeOfString:cue options:NSRegularExpressionSearch].location==NSNotFound)return nil;
        return [s stringByTrimmingCharactersInSet:NSCharacterSet.newlineCharacterSet];
    } @finally { close(fd); }
}
-(void)readSidecar:(NSURL*)url revision:(NSUInteger)rev{
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        NSString *text=readCaption(url);
        dispatch_async(dispatch_get_main_queue(),^{
            if(rev!=self->revision||!self->attached)return;
            if(!text||!addCaption(text,url.lastPathComponent)){
                NSAlert *alert=[NSAlert new];alert.messageText=@"Could not load subtitles";
                alert.informativeText=@"Choose a UTF-8 SRT or WebVTT file up to 2 MB. Up to eight files per video.";
                [alert beginSheetModalForWindow:self->window completionHandler:nil];
            }
        });
    });
}
-(void)changeTrack:(NSMenuItem*)item{
    NSDictionary *args=item.representedObject;
    if([args[@"revision"] unsignedIntegerValue]!=revision)return;
    BOOL audio=[args[@"audio"] boolValue];
    if(args[@"id"]){
        if(!chooseTrack(audio,[args[@"id"] integerValue]))NSBeep();
    }else if(args[@"delay"]){
        if(!setDelayMs(audio,[args[@"delay"] integerValue]))NSBeep();
    }else{
        NSUInteger rev=revision;
        NSOpenPanel *p=[NSOpenPanel openPanel];
        p.allowedContentTypes=@[[UTType typeWithFilenameExtension:@"srt"],[UTType typeWithFilenameExtension:@"vtt"]];
        [p beginSheetModalForWindow:window completionHandler:^(NSModalResponse r){
            if(r==NSModalResponseOK)[self readSidecar:p.URL revision:rev];
        }];
    }
}
-(NSMenu*)trackMenu{
    NSMenu *menu=[NSMenu new];
    for(int k=0;k<2;k++){
        BOOL audio=k==0;
        NSArray *rows=trackRows(audio);
        if(!rows.count&&audio)continue;
        NSString *title=audio?@"Audio":@"Subtitles";
        NSMenu *sub=[NSMenu new];sub.autoenablesItems=NO;
        [menu addItemWithTitle:title action:nil keyEquivalent:@""].submenu=sub;
        NSMenuItem *off=nil;
        if(state.video&&rows.count){
            off=[sub addItemWithTitle:@"Off" action:@selector(changeTrack:) keyEquivalent:@""];
            off.target=self;off.state=NSControlStateValueOn;
            off.representedObject=@{@"audio":@(audio),@"id":@0,@"revision":@(revision)};
        }
        for(NSDictionary *row in rows){
            NSMenuItem *it=[sub addItemWithTitle:row[@"label"] action:@selector(changeTrack:) keyEquivalent:@""];
            it.target=self;it.representedObject=@{@"audio":@(audio),@"id":row[@"id"],@"revision":@(revision)};
            if([row[@"selected"] boolValue]){it.state=NSControlStateValueOn;off.state=NSControlStateValueOff;}
        }
        if(!audio){
            NSMenuItem *it=[sub addItemWithTitle:@"Open SRT or WebVTT…" action:@selector(changeTrack:) keyEquivalent:@""];
            it.target=self;it.representedObject=@{@"revision":@(revision)};
        }
        if(!rows.count)continue;
        [sub addItem:NSMenuItem.separatorItem];
        NSInteger ms=delayMs(audio);
        NSMenu *sync=[NSMenu new];sync.autoenablesItems=NO;
        [sub addItemWithTitle:[NSString stringWithFormat:@"Sync  %+ld ms",ms] action:nil keyEquivalent:@""].submenu=sync;
        for(NSNumber *delta in @[@-500,@-50,@0,@50,@500]){
            NSInteger step=delta.integerValue,value=step?ms+step:0;
            NSString *label=step?[NSString stringWithFormat:@"%@  %+ld ms",step<0?@"Earlier":@"Later",step]:@"Reset";
            NSMenuItem *it=[sync addItemWithTitle:label action:@selector(changeTrack:) keyEquivalent:@""];
            it.target=self;it.enabled=labs(value)<=30000;
            it.representedObject=@{@"revision":@(revision),@"audio":@(audio),@"delay":@(value)};
        }
    }
    return menu;
}
