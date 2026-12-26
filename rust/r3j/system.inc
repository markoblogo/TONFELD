#include "../r6a1/queue.inc"
#ifdef TF047_NETWORK
#include "../network/host.inc"
#else
-(void)networkStream:(id)sender {
    NSString *path=[NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:@"Contents/Helpers/TONFELD Network.app/Contents/MacOS/Network"];
    NSTask *task=[NSTask new];task.executableURL=[NSURL fileURLWithPath:path];
    if(![task launchAndReturnError:nil]){[self notice:@"Network player unavailable"];return;}
    if(state.ready&&!state.paused)setValue(Pause,1);
}
#endif
-(void)systemAction:(NSMenuItem*)item {
    NSInteger op=item.tag;
#ifdef TF047_ADAPTIVE
    if(op>=960&&op<=962){
        tfQualityMode((unsigned)(op-960));
        for(NSMenuItem *choice in item.menu.itemArray)choice.state=choice.tag==op;
        return;
    }
#endif
#ifdef TF_R6A2
    if(op==908){[self toggleIntegrations:nil];return;}
    if(op==907){showVinyl=!showVinyl;[self changeAudio:nil];fitNext=YES;return;}
#endif
    if(op==950||op==951){[self stepSeconds:op==950?-10:10];return;}
    if(op==905){[self shuffleRemaining];return;}
    if(op==906){repeatQueue=!repeatQueue;lastSecond=-1;return;}
    if(op>=1000){[self setSleepMinutes:op-1000];return;}
    if(op==900){[self showRack:nil];return;}
    if(op==901){[self refreshLibrary:nil];return;}
    if(op==902){NSButton *b=[NSButton new];b.tag=6;[self shelfButton:b];return;}
    if(op==903){[self cutCommand:item.title];return;}
    if(op==904){[self pictureAction:item.title];return;}
    if(floatingVideo&&(op==Queue||op==Full||op==Mini||op==Go))[self leavePip];
    [self action:buttons[@(op)]];
}
-(BOOL)validateMenuItem:(NSMenuItem*)item{
    if(item.action!=@selector(systemAction:))return YES;
    NSInteger op=item.tag;
#ifdef TF_R6A2
    if(op>1000){item.state=!testing&&[NSUserDefaults.standardUserDefaults integerForKey:@"SleepMinutes"]==op-1000;return YES;}
    if(op==908){item.state=integrationTask.running;return YES;}
    if(op==907){item.state=showVinyl;return YES;}
#endif
    if(op==950||op==951)return state.ready&&state.duration>0;
    if(op==905)return index>=0&&index+2<files.count;
    if(op==906){item.state=repeatQueue;return YES;}
    if(op==1000)return sleepAlarm.valid;
    if(op==904)return state.ready&&state.video&&!self.full;
    if(op==903)return state.ready&&!exportBusy;
    if(op>=900)return YES;
    return buttons[@(op)].enabled;
}
-(void)systemMenus {
    NSMenu *bar=[NSMenu new];
    for(NSArray *group in @[
        @[@"TONFELD",@[@"About TONFELD",@"orderFrontStandardAboutPanel:"],@[@"Hide TONFELD",@"hide:",@"h"],@[@"Quit TONFELD",@"terminate:",@"q"]],
        @[@"File",@[@"Open Files…",@(Browse),@"o"],@[@"Add Folder…",@902],@[@"Library and Queue",@(Queue),@"l"],@[@"Refresh Library",@901,@"r"],@[@"Close Window",@"performClose:",@"w"]],
        @[@"Edit",@[@"Undo",@"undo:",@"z"],@[@"Cut",@"cut:",@"x"],@[@"Copy",@"copy:",@"c"],@[@"Paste",@"paste:",@"v"],@[@"Select All",@"selectAll:",@"a"]],
        @[@"Playback",@[@"Play / Pause",@(Play)],@[@"Stop",@(Halt)],@[@"Previous",@(Prev)],@[@"Next",@(Next)],@[@"Shuffle Remaining",@905],@[@"Repeat Queue",@906],@[@"Back 5 Seconds",@(Back)],@[@"Forward 5 Seconds",@(Forward)],@[@"Back 10 Seconds (⇧←)",@950],@[@"Forward 10 Seconds (⇧→)",@951],@[@"Go to Time…",@(Go)],@[@"Speed",@(Rate)],@[@"Chapters and Bookmarks",@(Places)]],
        @[@"Sleep Timer",@[@"15 min",@1015],@[@"30 min",@1030],@[@"45 min",@1045],@[@"60 min",@1060],@[@"90 min",@1090],@[@"120 min",@1120],@[@"Cancel Timer",@1000]],
        @[@"Audio",@[@"Mute / Unmute",@(Sound)],@[@"Tracks and Subtitles",@(Tracks)],@[@"Equalizer and Output…",@900]],
        @[@"Video",@[@"Picture in Picture",@904],@[@"Fit",@904],@[@"Fill and Crop",@904],@[@"Rotate Clockwise",@904],@[@"Reset Picture",@904]],
        @[@"Selection",@[@"Set In",@903],@[@"Set Out",@903],@[@"Loop Selection",@903],@[@"Clear Selection",@903],@[@"Save Frame…",@903],@[@"Export Audio…",@903],@[@"Export Clip…",@903],@[@"Export GIF…",@903]],
        @[@"Window",@[@"Minimize",@"performMiniaturize:",@"m"],@[@"Compact",@(Mini)],@[@"Full Screen",@(Full)]]]){
        NSMenu *m=[[NSMenu alloc]initWithTitle:group[0]];
        [bar addItemWithTitle:group[0] action:nil keyEquivalent:@""].submenu=m;
        if([group[0] isEqual:@"Window"])NSApp.windowsMenu=m;
        for(NSUInteger i=1;i<group.count;i++){
            NSArray *row=group[i];BOOL local=[row[1] isKindOfClass:NSNumber.class];
            NSMenuItem *it=[m addItemWithTitle:row[0] action:local?@selector(systemAction:):NSSelectorFromString(row[1]) keyEquivalent:row.count>2?row[2]:@""];
            if(local){it.tag=[row[1] integerValue];it.target=self;}
        }
    }
#ifdef TF_R6A2
    NSMenuItem *visual=[[[bar itemWithTitle:@"Audio"] submenu] addItemWithTitle:@"Vinyl & Level" action:@selector(systemAction:) keyEquivalent:@""];
    NSMenuItem *api=[[[bar itemAtIndex:0] submenu] insertItemWithTitle:@"Local Integrations" action:@selector(systemAction:) keyEquivalent:@"" atIndex:1];
    api.tag=908;api.target=self;
    visual.tag=907;visual.target=self;
#endif
#ifdef TF047_ADAPTIVE
    if(getenv("TF047_STREAM")){
        NSMenu *quality=[[NSMenu alloc] initWithTitle:@"Streaming Quality"];
        NSMenuItem *root=[bar itemWithTitle:@"Video"];
        [root.submenu addItem:NSMenuItem.separatorItem];
        [root.submenu addItemWithTitle:quality.title action:nil keyEquivalent:@""].submenu=quality;
        for(NSString *label in @[@"Auto",@"Prioritize Text",@"Keep Text Sharp (May Buffer)"]){
            NSMenuItem *choice=[quality addItemWithTitle:label action:@selector(systemAction:) keyEquivalent:@""];
            choice.target=self;choice.tag=959+quality.numberOfItems;
            choice.state=choice.tag==960+tfGetQualityMode();
        }
        if(testing&&getenv("TF047_MODE")){
            unsigned m=atoi(getenv("TF047_MODE"));
            if(m<=2)[quality performActionForItemAtIndex:m];
            fprintf(stderr,"QUALITY MENU %u checked=%d\n",tfGetQualityMode(),(int)[quality itemAtIndex:tfGetQualityMode()].state);
        }
    }
#endif
    NSString *network=[NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:@"Contents/Helpers/TONFELD Network.app"];
    if([NSFileManager.defaultManager fileExistsAtPath:network]){
        NSMenuItem *url=[[bar itemWithTitle:@"File"].submenu insertItemWithTitle:@"Open Network Stream…" action:@selector(networkStream:) keyEquivalent:@"u" atIndex:1];
        url.target=self;
    }
    NSApp.mainMenu=bar;
}
-(BOOL)remoteAction:(NSInteger)op time:(double)t {
#ifdef TF047_NETWORK
    if(networkPane)return NO;
#endif
    if(!attached||!state.ready)return NO;
    if(op==1||op==2){
        if(op==1&&state.eof)setValue(Seek,0);
        setValue(Pause,op==2);return YES;
    }
    if(op==3){
        if(!isfinite(t)||t<0||t>state.duration)return NO;
        [self go:t];return YES;
    }
    if(op==Prev&&index<=0)return NO;
    if(op==Next&&!repeatQueue&&index+1>=files.count)return NO;
    if(op!=Play&&op!=Halt&&op!=Next&&op!=Prev)return NO;
    [self action:buttons[@(op)]];return YES;
}
-(void)startRemote {
    remoteTargets=[NSMutableArray array];
    MPRemoteCommandCenter *c=MPRemoteCommandCenter.sharedCommandCenter;
    __weak Shell *owner=self;
    for(NSArray *pair in @[@[c.playCommand,@1],@[c.pauseCommand,@2],@[c.togglePlayPauseCommand,@(Play)],@[c.previousTrackCommand,@(Prev)],@[c.nextTrackCommand,@(Next)],@[c.stopCommand,@(Halt)],@[c.changePlaybackPositionCommand,@3]]){
        MPRemoteCommand *command=pair[0];NSInteger op=[pair[1] integerValue];
        id token=[command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e){
            double t=op==3?[(MPChangePlaybackPositionCommandEvent*)e positionTime]:0;
            dispatch_async(dispatch_get_main_queue(),^{[owner remoteAction:op time:t];});
            return MPRemoteCommandHandlerStatusSuccess;
        }];
        [remoteTargets addObject:@[command,token]];
    }
}
-(void)stopRemote {
    if(!remoteTargets)return;
    for(NSArray *pair in remoteTargets)[pair[0] removeTarget:pair[1]];
    remoteTargets=nil;published=nil;
    MPNowPlayingInfoCenter *center=MPNowPlayingInfoCenter.defaultCenter;
    center.playbackState=MPNowPlayingPlaybackStateStopped;center.nowPlayingInfo=nil;
}
-(void)updateRemote {
    if(testing&&!getenv("TF_R3J_REMOTE"))return;
    if(!state.ready||!files.count){if(remoteTargets)[self stopRemote];return;}
    if(!remoteTargets)[self startRemote];
    double rate=state.paused||state.eof?0:state.speed;
    if(lastSecond==(NSInteger)state.time&&[published[@"rev"] unsignedIntegerValue]==revision&&[published[@"rate"] isEqual:@(rate)]&&[published[@"count"] integerValue]==files.count)return;
    lastSecond=(NSInteger)state.time;
    published=@{@"rev":@(revision),@"rate":@(rate),@"count":@(files.count)};
    MPRemoteCommandCenter *c=MPRemoteCommandCenter.sharedCommandCenter;
    c.previousTrackCommand.enabled=index>0;c.nextTrackCommand.enabled=index+1<files.count||(repeatQueue&&files.count);
    c.changePlaybackPositionCommand.enabled=state.duration>0;
    MPNowPlayingInfoCenter *center=MPNowPlayingInfoCenter.defaultCenter;
    center.nowPlayingInfo=@{MPMediaItemPropertyTitle:currentKey?[shelf title:currentKey]:files[index].lastPathComponent,
        MPMediaItemPropertyArtist:currentKey?[shelf artist:currentKey]:@"",
        MPNowPlayingInfoPropertyMediaType:@(state.video?MPNowPlayingInfoMediaTypeVideo:MPNowPlayingInfoMediaTypeAudio),
        MPMediaItemPropertyPlaybackDuration:@(state.duration),MPNowPlayingInfoPropertyElapsedPlaybackTime:@(state.time),
        MPNowPlayingInfoPropertyPlaybackRate:@(rate),MPNowPlayingInfoPropertyPlaybackQueueIndex:@(index),
        MPNowPlayingInfoPropertyPlaybackQueueCount:@(files.count)};
    center.playbackState=rate?MPNowPlayingPlaybackStatePlaying:MPNowPlayingPlaybackStatePaused;
}
#include "library.inc"
#include "probe.inc"
