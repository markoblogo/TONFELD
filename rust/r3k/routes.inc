-(void)closeBook:(id)sender {
    if(!reading||reading.hidden)return;
    [reading saveBook];reading.generation++;reading.hidden=YES;
    [window makeFirstResponder:nil];[self showDeck:YES];
    if(readerMini&&!self.full&&!compact)[self mini];
}
-(void)showBook:(id)sender {
#ifdef TF047_NETWORK
    [self closeNetwork];
#endif
    if(floatingVideo)[self leavePip];
    if(!board.hidden)[self hideShelf];
    if(!reading.hidden){[self closeBook:nil];return;}
    readerMini=compact;if(compact)[self mini];
    [self showDeck:YES];reading.frame=window.contentView.bounds;reading.hidden=NO;
    if(![sender isKindOfClass:NSString.class]&&reading.prefs[@"root"]&&reading.prefs[@"id"])[reading fetch:reading.prefs[@"root"] file:@"" identity:reading.prefs[@"id"]];
}
#include "../r6a1/link.inc"
-(void)online:(NSMenuItem*)item{
#ifdef TF047_NETWORK
    [self closeNetwork];
#endif
    BOOL browser=item.tag==3;
    if(!browser&&service.running)return;
    [self closeBook:nil];
    if(!browser){if(state.ready)setValue(Pause,1);[self stopRemote];}
    NSString *root=NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent;
    NSTask *task=[NSTask new];
    task.executableURL=[NSURL fileURLWithPath:[[root stringByAppendingPathComponent:@"electron"] stringByResolvingSymlinksInPath]];
    task.arguments=@[[root stringByAppendingPathComponent:browser?@"Browser":@"Sources"],@"--preview-test",item.tag==4?@"--source-studio":item.tag==2?@"--source-ytm":@"--source-radio"];
#ifdef TF_046_RELEASE
    if(item.tag==5){
        task.executableURL=[NSURL fileURLWithPath:[root stringByAppendingPathComponent:@"TONFELD TV.app/Contents/MacOS/TV"]];
        task.arguments=@[];
    }
#elif defined(TF_046F)
    if(item.representedObject){[self notice:@"Open STUDIO from LOCAL"];return;}
    if(item.tag==5){
        task.executableURL=[NSURL fileURLWithPath:[root stringByAppendingPathComponent:@"TONFELD TV 046F1 Preview.app/Contents/MacOS/TVPreview"]];
        task.arguments=@[];
    }else if(item.tag==4){
        task.executableURL=[NSURL fileURLWithPath:[[root stringByAppendingPathComponent:@"kit/preview-electron"] stringByResolvingSymlinksInPath]];
        task.arguments=@[[root stringByAppendingPathComponent:@"studio.cjs"]];
    }else{[self notice:@"Use STUDIO or TV in this Preview"];return;}
#endif
    if(item.tag==1 && [item.representedObject isKindOfClass:NSString.class])
        task.arguments=[task.arguments arrayByAddingObject:[@"--quick-radio=" stringByAppendingString:item.representedObject]];
    if(testing){
        NSMutableDictionary *env=NSProcessInfo.processInfo.environment.mutableCopy;
        env[@"TF_R3K_QA"]=@"1";task.environment=env;
    }
#ifdef TF_R6A1
    NSPipe *pipe=nil,*reply=nil;
    NSData *request=nil;
    NSUInteger sentRevision=revision;
    if(item.tag==4&&item.representedObject){
        NSData *bytes=[NSJSONSerialization dataWithJSONObject:item.representedObject options:0 error:nil];
        if(!bytes||bytes.length>12582912){[self notice:@"Invalid selection"];return;}
        task.arguments=[task.arguments arrayByAddingObject:@"--player-link"];
        pipe=[NSPipe pipe];task.standardInput=pipe;request=bytes;
        reply=[NSPipe pipe];task.standardOutput=reply;
        reply.fileHandleForReading.readabilityHandler=^(NSFileHandle *h){
            NSData *data=h.availableData;
            if(!data.length){h.readabilityHandler=nil;return;}
            NSString *str=[[NSString alloc]initWithData:data encoding:NSUTF8StringEncoding];
            for(NSString *line in [str componentsSeparatedByString:@"\n"])if([line hasPrefix:@"TF_SEEK="]){
                double t=[line substringFromIndex:8].doubleValue;
                dispatch_async(dispatch_get_main_queue(),^{
                    if(self->attached&&self->revision==sentRevision&&isfinite(t)&&t>=0&&t<=self->state.duration)[self go:t];
                });
            }
        };
    }
#endif
    if(!browser){
        service=task;
        task.terminationHandler=^(NSTask *child){
            dispatch_async(dispatch_get_main_queue(),^{
                if(!self->attached||self->service!=child)return;
                if(self->testing)fprintf(stderr,"Source exited %d after %.3f s\n",child.terminationStatus,NSProcessInfo.processInfo.systemUptime-self->start);
                self->service=nil;self->radioStatus.visible=YES;[self->window makeKeyAndOrderFront:nil];[NSApp activateIgnoringOtherApps:YES];
#ifdef TF_R4C1
                if(item.tag==4&&(child.terminationStatus==41||child.terminationStatus==42)){
                    [self online:[self->sourceMenu itemAtIndex:child.terminationStatus-40]];return;
                }
#endif
#ifdef TF_046F
                if(getenv("TF046_CHECK")){
                    NSLog(@"Channel %ld returned %d",(long)item.tag,child.terminationStatus);
                    if(child.terminationStatus)exit(8);
                    if(item.tag==4)[self online:[self->sourceMenu itemWithTag:5]];
                    else [NSApp terminate:nil];
                    return;
                }
#endif
                if(child.terminationStatus)[self notice:@"Source unavailable"];
            });
        };
    }
    if(![task launchAndReturnError:nil]){service=browser?service:nil;[self notice:@"Cannot open Preview"];return;}
#ifdef TF_R6A1
    if(pipe)dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        [pipe.fileHandleForWriting writeData:request error:nil];[pipe.fileHandleForWriting closeFile];
    });
#endif
    if(testing)fprintf(stderr,"Source launched after %.3f s\n",NSProcessInfo.processInfo.systemUptime-start);
    if(!browser){radioStatus.visible=NO;[window orderOut:nil];}
    if(testing&&browser)browserQA=task;
}
-(BOOL)applicationShouldHandleReopen:(NSApplication*)app hasVisibleWindows:(BOOL)visible {
    if(service.running){[[NSRunningApplication runningApplicationWithProcessIdentifier:service.processIdentifier] activateWithOptions:0];return NO;}
    [window makeKeyAndOrderFront:nil];return NO;
}
-(void)sourcePopup:(id)sender{
    [[sourceMenu copy] popUpMenuPositioningItem:nil atLocation:NSZeroPoint inView:sender];
}
-(void)setupModes:(NSString*)dir {
    reading=[[BookPane alloc]initWithFrame:window.contentView.bounds profile:dir];
    reading.hidden=YES;[window.contentView addSubview:reading];
    NSButton *back=[reading button:@"Player" at:NSWidth(reading.bounds)-76 width:72 action:@selector(closeBook:)];
    back.target=self;back.autoresizingMask=NSViewMinXMargin|NSViewMinYMargin;
    sourceMenu=[[NSMenu alloc]initWithTitle:@"Source"];
    [NSApp.mainMenu insertItemWithTitle:@"Source" action:nil keyEquivalent:@"" atIndex:2].submenu=sourceMenu;
    int i=0;
    NSMutableArray *titles=[@[@"Reader",@"Radio & Recording",@"YouTube Music",@"Browser"] mutableCopy];
#ifdef TF_R4
    [titles addObject:@"STUDIO"];
#endif
#if defined(TF_046F) || defined(TF_046_RELEASE)
    [titles addObject:@"TV"];
#endif
    for(NSString *title in titles){
        NSMenuItem *it=[sourceMenu addItemWithTitle:title action:i?@selector(online:):@selector(showBook:) keyEquivalent:@[@"r",@"d",@"y",@"b",@"s",@"t"][i]];
        it.keyEquivalentModifierMask=NSEventModifierFlagCommand|NSEventModifierFlagShift;it.target=self;it.tag=i++;
#ifdef TF_046F
        it.hidden=it.tag>0&&it.tag<4;
#endif
    }
    if(!testing && !radioStatus){
        radioStatus=[NSStatusBar.systemStatusBar statusItemWithLength:NSVariableStatusItemLength];
        radioStatus.button.image=[NSImage imageWithSystemSymbolName:@"radio" accessibilityDescription:@"TONFELD Radio"];
        if(!radioStatus.button.image)radioStatus.button.title=@"FM";
        NSMenu *radio=[[NSMenu alloc] initWithTitle:@"TONFELD Radio"];
        for(NSString *name in @[@"Open Radio",@"Lo-Fi",@"Focus",@"Ambient",@"Jazz",@"Nature",@"Sleep"]){
            NSMenuItem *radioItem=[radio addItemWithTitle:name action:@selector(online:) keyEquivalent:@""];
            radioItem.target=self;radioItem.tag=1;
            if([name isEqualToString:@"Open Radio"])[radio addItem:NSMenuItem.separatorItem];
            else radioItem.representedObject=name;
        }
        radioStatus.menu=radio;
    }
    [sourceMenu addItem:NSMenuItem.separatorItem];
#ifdef TF_R6A1
    for(NSString *title in @[@"Send Current File to STUDIO",@"Quick Note…"]){
        NSMenuItem *cmd=[sourceMenu addItemWithTitle:title action:@selector(sendCurrent:) keyEquivalent:@""];
        cmd.target=self;cmd.tag=[title hasPrefix:@"Quick"];
    }
#endif
    NSInteger markTag=1;
    for(NSString *title in @[@"Set Reading Bookmark",@"Go to Reading Bookmark",@"Clear Reading Bookmark"]){
        NSMenuItem *mark=[sourceMenu addItemWithTitle:title action:@selector(readerMark:) keyEquivalent:@""];
        mark.target=reading;mark.tag=markTag++;
    }
    KeyButton *b=[KeyButton new];b.title=@"☰";b.glyph=@"square.grid.2x2";b.bordered=NO;
    b.toolTip=@"Sources · Reader, Radio, YouTube Music, Browser";[b setAccessibilityLabel:b.toolTip];
    b.target=self;b.action=@selector(sourcePopup:);buttons[@96]=b;[deck addSubview:b];[self layout];
}
-(void)modeProbe {
    if(phase==0&&state.ready){
        [self showBook:nil];[reading fetch:@(getenv("TF_R3K_TEST")) file:@"" identity:@""];
        phase++;return;
    }
    if(phase==1&&!reading.busy){
        if(reading.books.numberOfItems!=1||reading.ranges.count!=4||!reading.run.enabled){fprintf(stderr,"FAIL book\n");[NSApp terminate:nil];return;}
#ifdef TF_R6A2
        reading.page.selectedRange=NSMakeRange(6,1);
        [reading readerMark:[sourceMenu itemWithTitle:@"Set Reading Bookmark"]];
        reading.page.selectedRange=NSMakeRange(0,1);
        [reading readerMark:[sourceMenu itemWithTitle:@"Go to Reading Bookmark"]];
        if(reading.page.selectedRange.location!=6){fprintf(stderr,"FAIL BOOKMARK\n");[NSApp terminate:nil];return;}
        fprintf(stderr,"PASS BOOKMARK\n");
#endif
        reading.page.selectedRange=NSMakeRange(0,1);[reading toggle:nil];phase++;return;
    }
    if(phase==2&&reading.cursor>=2){
        [self closeBook:nil];
        NSDictionary *saved=[NSDictionary dictionaryWithContentsOfFile:reading.profile];
        if(!saved[@"root"]||[saved[reading.bookKey] integerValue]<=0){fprintf(stderr,"FAIL position\n");[NSApp terminate:nil];return;}
        fprintf(stderr,"PASS reader and speed\n");
        [self online:[sourceMenu itemAtIndex:getenv("TF_R4_TEST")?4:1]];phase++;return;
    }
    if(phase==3&&!service&&window.visible&&state.paused){
        fprintf(stderr,"PASS return paused\n");[self online:[sourceMenu itemAtIndex:3]];phase++;return;
    }
    if(phase==4&&browserQA&&!browserQA.running){
        if(!browserQA.terminationStatus&&window.visible&&state.paused)fprintf(stderr,"PASS Browser independence\n");
        [NSApp terminate:nil];
    }
}
