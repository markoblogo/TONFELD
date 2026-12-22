extern double readPicture(NSString*);
extern BOOL pictureSet(NSString*,double);

-(void)leavePip {
    if(!floatingVideo)return;
    floatingVideo=NO;
    returnButton.hidden=YES;
    window.movableByWindowBackground=NO;
    window.collectionBehavior=NSWindowCollectionBehaviorFullScreenPrimary;
    window.level=pinVideo?NSFloatingWindowLevel:NSNormalWindowLevel;
    window.contentMinSize=NSMakeSize(420,280);
    [window setFrame:[window constrainFrameRect:savedFrame toScreen:window.screen] display:YES];
    [self showDeck:YES];[self layout];
}
-(void)togglePicture:(id)sender {
    if(floatingVideo){[self leavePip];return;}
    if(self.full||transition||!state.ready||!state.video)return;
    if(!board.hidden)[self hideShelf];
    if(compact)[self mini];
    savedFrame=window.frame;
    NSRect area=window.screen.visibleFrame;
    CGFloat w=MIN(400,NSWidth(area)*.4),h=w*9/16;
    floatingVideo=YES;
    window.contentMinSize=NSMakeSize(224,126);
    window.collectionBehavior=NSWindowCollectionBehaviorCanJoinAllSpaces|NSWindowCollectionBehaviorFullScreenAuxiliary;
    window.level=NSFloatingWindowLevel;
    window.movableByWindowBackground=YES;
    [self showDeck:NO];
    [window setFrame:NSMakeRect(NSMaxX(area)-w-16,NSMinY(area)+16,w,h) display:YES];
    returnButton.hidden=NO;
}
-(void)pictureAction:(NSString*)cmd {
    if([cmd isEqual:@"Picture in Picture"]||[cmd isEqual:@"Return to Player"]){[self togglePicture:nil];return;}
    if([cmd isEqual:@"Always on Top"]){
        pinVideo=!pinVideo;window.level=pinVideo?NSFloatingWindowLevel:NSNormalWindowLevel;return;
    }
    double z=zoomStops,r=ratio;int a=angle;BOOL crop=fillVideo;
    if([cmd isEqual:@"Reset Picture"]){z=0;r=-1;a=0;crop=NO;}
    else if([cmd isEqual:@"Fit"]||[cmd isEqual:@"Fill and Crop"]){crop=![cmd isEqual:@"Fit"];z=0;}
    else if([cmd isEqual:@"Zoom In"])z=MIN(2,z+.25);
    else if([cmd isEqual:@"Zoom Out"])z=MAX(-2,z-.25);
    else if([cmd isEqual:@"Rotate Clockwise"])a=(a+90)%360;
    else if([cmd isEqual:@"Rotate Left"])a=(a+270)%360;
    else if([cmd isEqual:@"Original"])r=-1;
    else {
        NSArray *pair=[cmd componentsSeparatedByString:@":"];
        if(pair.count!=2||[pair[1] doubleValue]<=0)return;
        r=[pair[0] doubleValue]/[pair[1] doubleValue];
    }
    if(!pictureSet(@"video-aspect-override",r)||!pictureSet(@"video-rotate",a)||
       !pictureSet(@"panscan",crop)||!pictureSet(@"video-zoom",z)){
        pictureSet(@"video-aspect-override",ratio);pictureSet(@"video-rotate",angle);
        pictureSet(@"panscan",fillVideo);pictureSet(@"video-zoom",zoomStops);
        [self notice:@"Picture setting unavailable"];return;
    }
    zoomStops=z;ratio=r;angle=a;fillVideo=crop;
    [self notice:[NSString stringWithFormat:@"%@ · %.0f%% · %d°",crop?@"Fill":@"Fit",100*exp2(z),a]];
}
-(void)choosePicture:(NSMenuItem*)item{[self pictureAction:item.title];}
-(void)moveOutput:(NSMenuItem*)item {
    NSScreen *output=item.representedObject;
    if(![NSScreen.screens containsObject:output]||self.full||transition)return;
    NSRect area=output.visibleFrame,frame=window.frame;
    frame.size.width=MIN(NSWidth(frame),NSWidth(area));
    frame.size.height=MIN(NSHeight(frame),NSHeight(area));
    frame.origin=NSMakePoint(round(NSMidX(area)-NSWidth(frame)/2),round(NSMidY(area)-NSHeight(frame)/2));
    [window setFrame:frame display:YES];
}
-(NSMenu*)pictureOptions {
    NSMenu *menu=[NSMenu new];
    for(NSString *name in @[@"Fit",@"Fill and Crop",@"Aspect Ratio",@"Zoom In",@"Zoom Out",@"Rotate Left",@"Rotate Clockwise",@"Reset Picture",@"-", @"Always on Top",floatingVideo?@"Return to Player":@"Picture in Picture"]){
        if(self.full&&[name isEqual:@"-"])break;
        if([name isEqual:@"-"]){[menu addItem:NSMenuItem.separatorItem];continue;}

        if(floatingVideo&&[name isEqual:@"Always on Top"])continue;
        NSMenuItem *item=[menu addItemWithTitle:name action:@selector(choosePicture:) keyEquivalent:@""];
        item.target=self;
        if([name isEqual:@"Aspect Ratio"]){
            NSMenu *sub=[NSMenu new];item.submenu=sub;
            for(NSString *label in @[@"Original",@"1:1",@"4:3",@"16:9",@"16:10",@"2.35:1",@"9:16"]){
                NSMenuItem *entryItem=[sub addItemWithTitle:label action:@selector(choosePicture:) keyEquivalent:@""];
                entryItem.target=self;
                NSArray *parts=[label componentsSeparatedByString:@":"];
                double value=parts.count==2?[parts[0] doubleValue]/[parts[1] doubleValue]:-1;
                entryItem.state=fabs(value-ratio)<.0001;
            }
        }
        if([name isEqual:@"Always on Top"])item.state=pinVideo;
        if([name isEqual:fillVideo?@"Fill and Crop":@"Fit"])item.state=zoomStops==0;
    }
    if(!self.full&&NSScreen.screens.count>1){
        NSMenu *sub=[NSMenu new];
        [menu addItemWithTitle:@"Move to Display" action:nil keyEquivalent:@""].submenu=sub;
        for(NSScreen *display in NSScreen.screens){
            NSMenuItem *i=[sub addItemWithTitle:display.localizedName action:@selector(moveOutput:) keyEquivalent:@""];
            i.target=self;i.representedObject=display;i.state=display==window.screen;
        }
    }
    return menu;
}
-(void)pictureMenu:(id)sender {
    NSMenu *menu=[self pictureOptions];
    if([sender isKindOfClass:NSEvent.class])[NSMenu popUpContextMenu:menu withEvent:sender forView:screen];
    else [menu popUpMenuPositioningItem:nil atLocation:NSZeroPoint inView:sender];
}
-(void)setupPicture {
    ratio=-1;
    KeyButton *b=[KeyButton new];b.bordered=NO;b.title=@"V";b.glyph=@"rectangle.on.rectangle";
    b.toolTip=@"Picture · Fit, zoom (−/+), rotation (R), reset (0), PiP (⌥P)";
    [b setAccessibilityLabel:b.toolTip];b.target=self;b.action=@selector(pictureMenu:);
    buttons[@98]=b;[deck addSubview:b];
    returnButton=[KeyButton new];returnButton.bordered=NO;returnButton.title=@"↩";returnButton.glyph=@"pip.exit";
    returnButton.toolTip=@"Return to Player (Esc)";[returnButton setAccessibilityLabel:returnButton.toolTip];
    returnButton.target=self;returnButton.action=@selector(togglePicture:);
    returnButton.frame=NSMakeRect(NSWidth(screen.frame)-36,8,28,21);
    returnButton.autoresizingMask=NSViewMinXMargin|NSViewMaxYMargin;
    returnButton.hidden=YES;[window.contentView addSubview:returnButton];
    [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskRightMouseDown handler:^NSEvent*(NSEvent *e){
        if(e.window==self->window&&self->state.video&&!self->screen.hidden&&self->board.hidden&&NSPointInRect(e.locationInWindow,self->screen.frame)){
            [self pictureMenu:e];return nil;
        }
        return e;
    }];
}
-(void)pictureProbe {
    if(!state.ready||!state.video||state.time<.15)return;
    static double t;static NSRect original;
    if(!phase){
        if([self pictureOptions].numberOfItems<10)goto fail;
        [self pictureAction:@"Always on Top"];
        if(window.level!=NSFloatingWindowLevel)goto fail;
        original=window.frame;t=state.time;
        [self pictureAction:@"4:3"];[self pictureAction:@"Zoom In"];[self pictureAction:@"Rotate Clockwise"];
        phase++;return;
    }
    if(phase==1){
        fprintf(stderr,"aspect=%.4f zoom=%.2f angle=%.0f\n",readPicture(@"video-aspect-override"),readPicture(@"video-zoom"),readPicture(@"video-rotate"));
        if(fabs(readPicture(@"video-aspect-override")-4./3)>.001||readPicture(@"video-rotate")!=90||readPicture(@"video-zoom")!=.25)goto fail;
        [self pictureAction:@"Fill and Crop"];[self togglePicture:nil];phase++;return;
    }
    if(phase==2){
        if(!floatingVideo||!deck.hidden||window.level!=NSFloatingWindowLevel||readPicture(@"panscan")!=1||readPicture(@"video-zoom")!=0||!NSEqualSizes(screen.frame.size,window.contentView.bounds.size))goto fail;
        if(state.time<t+.3)return;
        [self leavePip];[self pictureAction:@"Reset Picture"];phase++;return;
    }
    if(!NSEqualRects(original,window.frame)||deck.hidden||readPicture(@"video-rotate")!=0||readPicture(@"panscan")!=0||readPicture(@"video-aspect-override")!=-1)goto fail;
    if(window.level!=NSFloatingWindowLevel)goto fail;
    [self pictureAction:@"Always on Top"];
    if(window.level!=NSNormalWindowLevel)goto fail;
    fprintf(stderr,"PASS picture, PiP, restore; advanced %.3f\n",state.time-t);
    [NSApp terminate:nil];return;
fail:
    fprintf(stderr,"FAILED picture phase %d\n",phase);[NSApp terminate:nil];
}
