extern BOOL audioSet(NSString*,NSString*);
extern NSDictionary *outputs(void);
extern BOOL prepareAudio(NSString*);
static int hz[]={31,63,125,250,500,1000,2000,4000,8000,16000};
static int curves[][10]={{0},{4,4,3,1},{-4,-3,-2,0,1,2,3,2,0,-1},{1,2,2,1,0,0,-1,-1,-2,-2},{-2,-1,0,0,0,1,2,2,1,0}};
-(void)syncAudio:(NSNotification*)note {
    if(getenv("TF_R3G_PCM"))fprintf(stderr,"sync gapless=%ld files=%ld index=%ld\n",(long)continuous.state,(long)files.count,(long)index);
    if(note&&(!files.count||![note.object isEqual:files[index]]))return;
    NSSet *types=[NSSet setWithArray:[@"wav flac mp3 m4a aiff aif alac ogg opus aac mka wma caf oga" componentsSeparatedByString:@" "]];
#ifdef TF_R3I
    if(looping){prepareAudio(nil);return;}
#endif
    if(!continuous.state||index+1>=files.count||![types containsObject:files[index].pathExtension.lowercaseString]||
       ![types containsObject:files[index+1].pathExtension.lowercaseString]){
        prepareAudio(nil);return;
    }
    if(!note&&!state.ready)return;
    if(queueKeys){
        NSString *signature=[shelf expected:queueKeys[index+1]];
        if(!signature){prepareAudio(nil);return;}
        tf_expect(signature.UTF8String);
    }
    if(!prepareAudio(files[index+1]))[self notice:@"Next track unavailable"];
}
-(void)advanceAudio:(NSNotification*)note {
    if(index+1>=files.count||![files[index+1] isEqual:note.object])return;
    if(available){places_op(Progress,0);[self savePlaces];}
    bound=available=advanced=recorded=NO;seekUntil=messageUntil=0;
#ifdef TF_R3I
    [self resetCuts];
#endif
    index++;revision++;currentKey=queueKeys[index];
    track.stringValue=files[index].lastPathComponent;track.toolTip=files[index];
    fprintf(stderr,"Audio handoff %ld\n",(long)index);
}
-(void)routes {
    NSDictionary *list=outputs();
    NSString *target=list[preferred]?preferred:@"auto";
    if(![route isEqual:target]){
        if(!audioSet(@"audio-device",target)){[self notice:@"Output unavailable"];return;}
        route=target;
    }
    if([[deviceBox.itemArray valueForKey:@"representedObject"] isEqual:[list.allKeys sortedArrayUsingSelector:@selector(compare:)]]&&[deviceBox.selectedItem.representedObject isEqual:route])return;
    [deviceBox removeAllItems];
    for(NSString *key in [list.allKeys sortedArrayUsingSelector:@selector(compare:)]){
        [deviceBox.menu addItemWithTitle:list[key] action:nil keyEquivalent:@""].representedObject=key;
        if([route isEqual:key])[deviceBox selectItem:deviceBox.lastItem];
    }
    deviceBox.toolTip=[route isEqual:preferred]?@"PLAYER audio output":@"Preferred device offline · system default";
}
-(void)changeAudio:(id)sender {
    NSInteger p=presetBox.indexOfSelectedItem;
    if([sender isKindOfClass:NSSlider.class]){
        custom=[bands valueForKey:@"integerValue"];p=5;[presetBox selectItemAtIndex:p];equalize.state=1;
    }else if(sender==presetBox)equalize.state=1;
    if(sender==deviceBox)preferred=deviceBox.selectedItem.representedObject;
    if(!sender||sender==deviceBox)[self routes];
    NSString *mode=@[@"no",@"track",@"album"][gainBox.indexOfSelectedItem];
    NSMutableArray *stages=[NSMutableArray array];
    if(gainBox.indexOfSelectedItem)[stages addObject:[NSString stringWithFormat:@"volume=replaygain=%@:replaygain_noclip=1",mode]];
    int peak=0;
    for(int i=0;i<10;i++){
        int g=p==5?[custom[i] intValue]:curves[p][i];
        bands[i].intValue=g;levels[i].stringValue=[NSString stringWithFormat:@"%+d",g];
        peak=MAX(peak,g);
    }
    if(equalize.state){
        if(peak)[stages addObject:[NSString stringWithFormat:@"volume=-%ddB",peak]];
        for(int i=0;i<10;i++)if(bands[i].intValue)
            [stages addObject:[NSString stringWithFormat:@"equalizer=f=%d:t=o:w=1:g=%d",hz[i],bands[i].intValue]];
    }
    NSString *filter=@"";
    if(stages.count){
        [stages addObject:@"alimiter=limit=0.95:attack=5:release=50:level=0:latency=1"];
        filter=[NSString stringWithFormat:@"lavfi=[%@]",[stages componentsJoinedByString:@","]];
    }
#ifdef TF_R6A2
    if(showVinyl)filter=[filter stringByAppendingString:filter.length?@",@tfmeter:lavfi=[astats=metadata=1:reset=1]":@"@tfmeter:lavfi=[astats=metadata=1:reset=1]"];
#endif
    if(sender!=deviceBox&&sender!=continuous&&!audioSet(@"af",filter)){[self notice:@"Audio filter rejected"];return;}
    if(!sender||sender==continuous){
        if(!audioSet(@"gapless-audio",continuous.state?@"weak":@"no")){[self notice:@"Gapless unavailable"];return;}
        if(sender)[self syncAudio:nil];
    }
    if(sender){
        NSDictionary *s=@{@"preset":presetBox.titleOfSelectedItem,@"eq":(equalize.state?@YES:@NO),@"custom":custom,@"output":preferred,@"gain":mode,@"gapless":(continuous.state?@YES:@NO)};
        if(![[NSJSONSerialization dataWithJSONObject:s options:0 error:nil] writeToFile:audioPath atomically:YES])[self notice:@"Audio settings not saved"];
    }
}
-(void)showRack:(id)sender{
    if(rack.visible){[rack orderOut:nil];return;}
    [self routes];[rack center];[rack makeKeyAndOrderFront:nil];
}
-(void)setupAudio:(NSString*)dir{
    audioPath=[dir stringByAppendingPathComponent:@"audio.json"];
    NSData *raw=[NSData dataWithContentsOfFile:audioPath];
    NSDictionary *s=raw?[NSJSONSerialization JSONObjectWithData:raw options:0 error:nil]:nil;
    if(![s isKindOfClass:NSDictionary.class])s=@{};
    preferred=[s[@"output"] isKindOfClass:NSString.class]?s[@"output"]:@"auto";
    rack=[[NSPanel alloc]initWithContentRect:NSMakeRect(0,0,450,248) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO];
    rack.title=@"TONFELD  ·  AUDIO";rack.releasedWhenClosed=NO;rack.backgroundColor=gray(26);
    rack.appearance=[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    NSView *v=rack.contentView;
    equalize=[NSButton checkboxWithTitle:@"EQ" target:self action:@selector(changeAudio:)];
    continuous=[NSButton checkboxWithTitle:@"Gapless" target:self action:@selector(changeAudio:)];
    equalize.frame=NSMakeRect(12,214,56,24);continuous.frame=NSMakeRect(344,214,95,24);
    [v addSubview:equalize];[v addSubview:continuous];
    equalize.state=[s[@"eq"] isEqual:@YES];continuous.state=[s[@"gapless"] isEqual:@YES];
    presetBox=[NSPopUpButton new];gainBox=[NSPopUpButton new];deviceBox=[NSPopUpButton new];
    presetBox.frame=NSMakeRect(68,212,105,27);gainBox.frame=NSMakeRect(177,212,160,27);deviceBox.frame=NSMakeRect(76,8,364,27);
    for(NSPopUpButton *box in @[presetBox,gainBox,deviceBox]){
        box.target=self;box.action=@selector(changeAudio:);[v addSubview:box];
    }
    [presetBox addItemsWithTitles:@[@"Flat",@"Bass",@"Voice",@"Warm",@"Clarity",@"Custom"]];
    [gainBox addItemsWithTitles:@[@"ReplayGain · Off",@"ReplayGain · Track",@"ReplayGain · Album"]];
    if([presetBox.itemTitles containsObject:s[@"preset"]])[presetBox selectItemWithTitle:s[@"preset"]];
    NSInteger m=[@[@"no",@"track",@"album"] indexOfObject:s[@"gain"]];
    [gainBox selectItemAtIndex:m==NSNotFound?0:m];
    NSTextField *label=[NSTextField labelWithString:@"Output"];label.frame=NSMakeRect(14,12,60,19);[v addSubview:label];
    bands=[NSMutableArray array];levels=[NSMutableArray array];
    NSMutableArray *vals=[NSMutableArray array];
    for(int i=0;i<10;i++){
        id x=[s[@"custom"] isKindOfClass:NSArray.class]&&[s[@"custom"] count]==10?s[@"custom"][i]:nil;
        [vals addObject:[x isKindOfClass:NSNumber.class]&&fabs([x doubleValue])<=6?@([x intValue]):@0];
        NSSlider *b=[NSSlider sliderWithValue:0 minValue:-6 maxValue:6 target:self action:@selector(changeAudio:)];
        b.frame=NSMakeRect(19+i*44,65,17,115);b.vertical=YES;b.continuous=NO;
        b.trackFillColor=lime();[b setAccessibilityLabel:[NSString stringWithFormat:@"%d Hz",hz[i]]];
        [v addSubview:b];[bands addObject:b];
        for(int j=0;j<2;j++){
            NSTextField *l=[NSTextField labelWithString:hz[i]<1000?@(hz[i]).stringValue:[NSString stringWithFormat:@"%dk",hz[i]/1000]];
            l.frame=NSMakeRect(6+i*44,j?184:43,42,18);l.alignment=NSTextAlignmentCenter;
            l.font=[NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightMedium];l.textColor=j?lime():gray(209);
            [v addSubview:l];if(j)[levels addObject:l];
        }
    }
    custom=vals;
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(syncAudio:) name:@"TFLoaded" object:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(advanceAudio:) name:@"TFAdvance" object:nil];
    [self changeAudio:nil];
    if(testing&&getenv("TF_R3G_UI")){
        [self showRack:nil];
        [presetBox selectItemWithTitle:@"Voice"];[self changeAudio:presetBox];
        bands[2].integerValue=4;[self changeAudio:bands[2]];
        if([presetBox.titleOfSelectedItem isEqual:@"Custom"]&&[custom[2] intValue]==4&&[route isEqual:@"auto"])
            fprintf(stderr,"PASS rack custom, outputs=%ld\n",(long)deviceBox.numberOfItems);
        if(deviceBox.numberOfItems>1&&!getenv("TF_R3G_PCM")){
            [deviceBox selectItemAtIndex:1];[self changeAudio:deviceBox];
            BOOL chosen=[route hasPrefix:@"coreaudio/"];
            preferred=@"coreaudio/TF-missing-device";[self routes];
            if(chosen&&[route isEqual:@"auto"])fprintf(stderr,"PASS output selection and missing fallback\n");
            [self changeAudio:deviceBox];
        }
        [rack orderOut:nil];
    }
}
