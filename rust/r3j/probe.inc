extern int shownFrames(void);
-(void)systemProbe {
    if(!state.ready||state.time<.035)return;
    if(getenv("TF_R3J_LIBRARY")){
        NSString *dir=@(getenv("TF_R3J_LIBRARY"));
        if(!phase){
            [self rememberFolder:dir];[self refreshLibrary:nil];phase++;return;
        }
        if(phase==1&&offline&&shelf.catalog.count==1){
            NSString *first=shelf.catalog.firstObject;
            [self toggleFavorite:first];
            [self showShelf];[self rebuildSections:1];
            search.stringValue=@"Alpha";[self filterShelf:nil];
            if(shown.count!=1)return;
            fprintf(stderr,"PASS first scan and search\n");
            [NSApp terminate:nil];return;
        }
        if(phase==1&&shelf.catalog.count==2&&offline.count==1&&[shelf.data[@"favorites"] count]==1&&[offline containsObject:[shelf.data[@"favorites"] firstObject]]){
            fprintf(stderr,"PASS rescan offline retained favorite\n");[NSApp terminate:nil];
        }
        return;
    }
    if(formatBatch){
        NSString *ext=files[index].pathExtension.lowercaseString;
        BOOL sound=[[@"mp3 wav flac m4a aac ogg opus aiff aif wma mka ac3" componentsSeparatedByString:@" "] containsObject:ext];
        if(sound?(selectedStream(@"audio")<0||state.video):(!state.video||shownFrames()<1))return;
        fprintf(stderr,"PLAY %s time=%.3f frames=%d audio=%d\n",ext.UTF8String,state.time,shownFrames(),selectedStream(@"audio"));
        if(index+1<files.count)[self load:index+1];else [NSApp terminate:nil];
        return;
    }
    if(!phase&&remoteTargets.count==7&&MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo&&NSApp.mainMenu.numberOfItems>=8){
        fprintf(stderr,"PASS menus and Now Playing\n");[self remoteAction:2 time:0];phase++;
    }else if(phase==1&&state.paused){[self remoteAction:1 time:0];phase++;}
    else if(phase==2&&!state.paused){[self remoteAction:Next time:0];phase++;}
    else if(phase==3&&index==1&&!state.video){[self remoteAction:Prev time:0];phase++;}
    else if(phase==4&&index==0&&state.video){[self remoteAction:3 time:2];phase++;}
    else if(phase==5&&state.time>=1.95){
        [self remoteAction:Play time:0];phase++;
    }else if(phase==6&&state.paused){
        fprintf(stderr,"PASS command routing\n");[self stopRemote];[NSApp terminate:nil];
    }
}
