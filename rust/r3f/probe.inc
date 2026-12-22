-(void)shelfProbe{
    const char *test=getenv("TF_R3F_TEST");
    #define REQUIRE(c) if(!(c)){fprintf(stderr,"FAIL phase=%d %s\n",phase,#c);[NSApp terminate:nil];return;}
    if(!strcmp(test,"import")){
        REQUIRE(!shelf.blocked&&profileOK)
        fprintf(stderr,"PASS import library=%lu queue=%lu recent=%lu lists=%lu favorites=%lu\n",[shelf catalog].count,[shelf.data[@"queue"] count],[shelf.data[@"recent"] count],[shelf.data[@"playlists"] count],[shelf.data[@"favorites"] count]);
        [NSApp terminate:nil];return;
    }
    if(!strcmp(test,"broken")){
        REQUIRE(shelf.blocked&&![shelf commit])
        fprintf(stderr,"PASS broken\n");[NSApp terminate:nil];return;
    }
    REQUIRE(!shelf.blocked&&profileOK)
    if(!strcmp(test,"changed")){
        if(!phase){[self installQueue:shelf.data[@"queue"] start:0];phase++;return;}
        REQUIRE(!state.ready)
        if([window.title containsString:@"Could not play file"]){
            fprintf(stderr,"PASS changed\n");[NSApp terminate:nil];
        }
        return;
    }
    if(!state.ready||state.time<.1)return;
    if(!strcmp(test,"read")){
        REQUIRE([shelf.data[@"queue"] count]==2 && [shelf.data[@"favorites"] count]==1)
        REQUIRE([shelf.data[@"recent"] count]==2&&[shelf.data[@"playlists"] count]==1)
        REQUIRE([shelf.data[@"playlists"][0][@"name"] isEqual:@"Cut B"])
        REQUIRE([shelf.data[@"playlists"][0][@"ids"] isEqual:shelf.data[@"queue"]])
        [self showShelf];[self rebuildSections:4];
        REQUIRE(shown.count==2)
        [table selectRowIndexes:[NSIndexSet indexSetWithIndex:1] byExtendingSelection:NO];
        NSButton *remove=[NSButton new];remove.tag=5;[self shelfButton:remove];
        REQUIRE(!board.hidden&&shown.count==1&&[[self playlist][@"ids"] count]==1&&[shelf.data[@"queue"] count]==2)
        fprintf(stderr,"PASS read\n");[NSApp terminate:nil];return;
    }
    if(!phase){
        [self showShelf];
        [self openPaths:@[[@(getenv("TF_R3C_OUT")) stringByAppendingPathComponent:@"fixtures"]] folder:YES];
        phase++;return;
    }
    if(phase==1){
        if(shown.count!=2)return;
        search.stringValue=@"wav";[self filterShelf:nil];REQUIRE(shown.count==1)
        [self sectionChanged:nil];[order selectItemAtIndex:1];[self filterShelf:nil];
        REQUIRE([[shelf title:shown[0]] isEqual:@"Alpha.mp4"])
        [table selectRowIndexes:[NSIndexSet indexSetWithIndex:0] byExtendingSelection:NO];
        [self toggleFavorite:shown[0]];
        [self playRow:nil];phase++;return;
    }
    if(phase==2){
        if(!recorded)return;
        REQUIRE(state.video && [shelf.data[@"recent"] count]==1)
        [self showShelf];[self rebuildSections:0];
        [table selectRowIndexes:[NSIndexSet indexSetWithIndex:0] byExtendingSelection:NO];
        NSButton *down=[NSButton new];down.tag=4;[self shelfButton:down];
        REQUIRE(index==1 && [queueKeys[1] isEqual:currentKey])
        [self saveList:@"Cut A" target:nil fromQueue:YES];
        [self saveList:@"Cut B" target:[self playlist] fromQueue:NO];
        REQUIRE(sections.indexOfSelectedItem==4)
        phase++;return;
    }
    if(phase==3){
        [board layoutSubtreeIfNeeded];
        NSBitmapImageRep *rep=[board bitmapImageRepForCachingDisplayInRect:board.bounds];
        [board cacheDisplayInRect:board.bounds toBitmapImageRep:rep];
        [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:[@(getenv("TF_R3C_OUT")) stringByAppendingPathComponent:@"shelf.png"] atomically:YES];
        [self hideShelf];[self action:buttons[@(Prev)]];phase++;return;
    }
    if(!recorded)return;
    REQUIRE(!state.video&&[shelf.data[@"recent"] count]==2)
    fprintf(stderr,"PASS write\n");[NSApp terminate:nil];
    #undef REQUIRE
}
