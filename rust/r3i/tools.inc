extern int tf_extract(const char*,const char*,int,double,double,int,int);
extern int selectedStream(NSString*);
-(NSString*)cutText {
    return [NSString stringWithFormat:@"IN %@   OUT %@%@",stamp(llround(cuts.leftTime*1000)),cuts.rightTime<0?@"—":stamp(llround(cuts.rightTime*1000)),looping?@"   ↻":@""];
}
-(void)setRepeat:(BOOL)on {
    BOOL was=looping;
    looping=NO;
    audioSet(@"ab-loop-a",@"no");audioSet(@"ab-loop-b",@"no");
    if(on&&cuts.leftTime>=0&&cuts.rightTime-cuts.leftTime>=.05){
        prepareAudio(nil);
        if(audioSet(@"ab-loop-b",@(cuts.rightTime).stringValue)&&audioSet(@"ab-loop-a",@(cuts.leftTime).stringValue)){
            looping=YES;
            if(!was||state.time<cuts.leftTime||state.time>=cuts.rightTime)[self go:cuts.leftTime];
            if(!was)setValue(Pause,0);
        }else{audioSet(@"ab-loop-b",@"no");[self notice:@"Loop unavailable"];}
    }else if(on)[self notice:@"Select at least 50 ms"];
    if(!looping&&(was||on))[self syncAudio:nil];
}
-(void)resetCuts {
    [hoverTimer invalidate];hoverSerial++;thumb.hidden=YES;hoverAt=-1;
    if(looping){looping=NO;[self setRepeat:NO];}
    cuts.leftTime=cuts.rightTime=-1;cuts.needsDisplay=YES;
}
-(void)boundary:(BOOL)left time:(double)t {
    if(!state.ready||!isfinite(t)||t<0||t>state.duration)return;
    if(left){
        if(t>=state.duration|| (cuts.rightTime>=0&&t>=cuts.rightTime)){[self notice:@"In must precede Out"];return;}
        cuts.leftTime=t;
    }else{
        if(cuts.leftTime<0||t<=cuts.leftTime){[self notice:@"Set In before Out"];return;}
        cuts.rightTime=t;
    }
    cuts.needsDisplay=YES;messageUntil=0;
    if(looping)[self setRepeat:YES];
}
-(void)thumbnailAt:(double)t {
    [hoverTimer invalidate];thumb.hidden=YES;
    NSUInteger ticket=++hoverSerial;
    hoverAt=t;
    if(t<0||!state.ready||!state.video||compact||deck.hidden||!board.hidden)return;
    hoverTimer=[NSTimer scheduledTimerWithTimeInterval:.14 repeats:NO block:^(NSTimer *timer){
        if(ticket!=self->hoverSerial||self->previewBusy||!self->state.ready)return;
        self->previewBusy=YES;
        NSString *src=self->files[self->index];
        NSString *tmp=[NSTemporaryDirectory() stringByAppendingPathComponent:NSUUID.UUID.UUIDString];
        int stream=selectedStream(@"video");
        double at=MIN(t,MAX(0,self->state.duration-.05));
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
            int rc=tf_extract(src.fileSystemRepresentation,tmp.fileSystemRepresentation,0,at,0,-1,stream);
            NSData *bytes=rc?nil:[NSData dataWithContentsOfFile:tmp];
            if(!rc)[NSFileManager.defaultManager removeItemAtPath:tmp error:nil];
            dispatch_async(dispatch_get_main_queue(),^{
                self->previewBusy=NO;
                if(ticket!=self->hoverSerial){if(self->hoverAt>=0)[self thumbnailAt:self->hoverAt];return;}
                if(!bytes||self->deck.hidden||self->compact||!self->board.hidden)return;
                self->thumb.image=[[NSImage alloc]initWithData:bytes];
                CGFloat x=NSWidth(self->screen.bounds)*t/MAX(.001,self->state.duration)-96;
                self->thumb.frame=NSMakeRect(MAX(0,MIN(NSWidth(self->screen.bounds)-192,x)),4,192,108);
                self->thumb.hidden=NO;
            });
        });
    }];
}
-(void)writeCut:(int)kind to:(NSString*)path start:(double)a end:(double)b audio:(int)aid video:(int)vid {
    if(exportBusy)return;
    exportBusy=YES;
    NSString *src=files[index];
    [self notice:@"Exporting…"];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        int rc=tf_extract(src.fileSystemRepresentation,path.fileSystemRepresentation,kind,a,b,aid,vid);
        dispatch_async(dispatch_get_main_queue(),^{
            self->exportBusy=NO;
            NSArray *errors=@[@"",@"Invalid range",@"Source changed or offline",@"Selection too long",@"Select a track",@"Choose a new filename or another folder",@"Export failed"];
            [self notice:rc?errors[rc]:[@"Saved · " stringByAppendingString:path.lastPathComponent]];
            if(self->testing)fprintf(stderr,"export kind=%d result=%d\n",kind,rc);
            else if(!rc)[NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:path]]];
        });
    });
}
-(void)cutCommand:(NSString*)cmd {
    if(!state.ready)return;
    if([cmd isEqual:@"Set In"]||[cmd isEqual:@"Set Out"]){
        BOOL left=[cmd isEqual:@"Set In"];
        double pts=state.video&&left?readPicture(@"video-pts"):readPicture(@"time-pos");
        [self boundary:left time:MIN(pts<0?state.time:pts,state.duration)];return;
    }
    if([cmd isEqual:@"Loop Selection"]){[self setRepeat:!looping];return;}
    if([cmd isEqual:@"Clear Selection"]){[self resetCuts];[self syncAudio:nil];return;}
    if(exportBusy){[self notice:@"Export in progress"];return;}
    NSArray *names=@[@"Save Frame…",@"Export Audio…",@"Export Clip…",@"Export GIF…"];
    NSUInteger i=[names indexOfObject:cmd];if(i==NSNotFound)return;
    if(i&&!(cuts.leftTime>=0&&cuts.rightTime>cuts.leftTime)){[self notice:@"Set In and Out first"];return;}
    int aid=selectedStream(@"audio"),vid=selectedStream(@"video");
    if((i==1&&aid<0)||(i!=1&&vid<0)){[self notice:@"Select a track first"];return;}
    double a=i?cuts.leftTime:readPicture(@"video-pts"),b=cuts.rightTime;
    if(a<0)a=state.time;
    if(!i)a=floor(a*1e6)/1e6;
    if(i&&b-a>[@[@0,@7200,@120,@15][i] doubleValue]){[self notice:@[@"",@"WAV limit · 2 h",@"MP4 limit · 120 s",@"GIF limit · 15 s"][i]];return;}
    NSString *ext=@[@"png",@"wav",@"mp4",@"gif"][i];
    NSUInteger token=revision;
    NSSavePanel *panel=NSSavePanel.savePanel;
    panel.allowedContentTypes=@[[UTType typeWithFilenameExtension:ext]];
    panel.nameFieldStringValue=[NSString stringWithFormat:@"%@-%lld.%@",files[index].lastPathComponent.stringByDeletingPathExtension,llround(a*1000),ext];
    [panel beginSheetModalForWindow:window completionHandler:^(NSModalResponse result){
        if(result!=NSModalResponseOK)return;
        if(token!=self->revision){[self notice:@"Source changed"];return;}
        [self writeCut:(int)i+1 to:panel.URL.path start:a end:b audio:aid video:vid];
    }];
}
-(void)cutItem:(NSMenuItem*)item{[self cutCommand:item.title];}
-(void)cutMenu:(id)sender {
    NSMenu *menu=[NSMenu new];menu.autoenablesItems=NO;
    for(NSString *name in @[@"Set In",@"Set Out",@"Loop Selection",@"Clear Selection",@"Save Frame…",@"Export Audio…",@"Export Clip…",@"Export GIF…"]){
        if([name isEqual:@"Save Frame…"])[menu addItem:NSMenuItem.separatorItem];
        NSMenuItem *item=[menu addItemWithTitle:name action:@selector(cutItem:) keyEquivalent:@""];
        item.target=self;
        if([name isEqual:@"Loop Selection"])item.state=looping;
        if([name hasPrefix:@"Export"]||[name hasPrefix:@"Loop"])item.enabled=cuts.rightTime>cuts.leftTime;
        if([name hasSuffix:@"…"]&&(exportBusy||(!state.video&&![name isEqual:@"Export Audio…"])))item.enabled=NO;
    }
    [menu popUpMenuPositioningItem:nil atLocation:NSZeroPoint inView:sender];
}
-(void)setupCuts {
    KeyButton *b=[KeyButton new];b.title=@"I/O";b.glyph=@"scissors";b.bordered=NO;
    b.toolTip=@"In (I), Out (O), loop (Y), frame (S) and export";[b setAccessibilityLabel:b.toolTip];
    b.target=self;b.action=@selector(cutMenu:);buttons[@97]=b;[deck addSubview:b];
    thumb=[NSImageView new];thumb.hidden=YES;thumb.imageScaling=NSImageScaleProportionallyUpOrDown;
    [window.contentView addSubview:thumb];
}
-(void)hookCuts {
    __weak Shell *owner=self;
    cuts.change=^(BOOL left,double t){[owner boundary:left time:t];};
    cuts.hover=^(double t){[owner thumbnailAt:t];};
}
#include "probe.inc"
