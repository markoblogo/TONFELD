if(getenv("TF_R6_UI")){
    if(getenv("TF_R6_QUEUE")){
        if(!phase&&state.ready&&files.count==3){
            [self shuffleRemaining];
            if(![queueKeys isEqual:shelf.data[@"queue"]])return;
            [self setSleepMinutes:15];[sleepAlarm fire];phase++;return;
        }
        if(phase==1&&state.paused){
            fprintf(stderr,"PASS TIMER SHUFFLE\n");
            repeatQueue=YES;[self load:2];phase++;return;
        }
        if(phase==2&&index==2&&state.ready){
            [self go:state.duration-.3];setValue(Pause,0);phase++;return;
        }
        if(phase==3&&index==0&&state.ready){
            fprintf(stderr,"PASS REPEAT\n");[NSApp terminate:nil];
        }
        return;
    }
    if(getenv("TF_R6_BROWSER")){
        if(!phase&&state.ready){[self online:[sourceMenu itemAtIndex:3]];phase++;return;}
        if(phase&&state.ready&&[files[index].lastPathComponent isEqual:@"handoff.wav"]&&!browserQA.running){
            fprintf(stderr,"PASS BROWSER TO PLAYER\n");[NSApp terminate:nil];
        }
        return;
    }
    if(getenv("TF_R6_API")){
        if(!phase&&state.ready){[self toggleIntegrations:nil];phase++;}
        if(apiVerified&&phase==1){fprintf(stderr,"PASS WS AUTH PING\n");[events.fileHandleForWriting closeFile];phase++;}
        if(phase==2&&!integrationTask.running){fprintf(stderr,"PASS EOF %d\n",integrationTask.terminationStatus);[NSApp terminate:nil];}
        return;
    }
    if(!phase&&state.ready&&state.time>.1){
        if(!state.video){
            if(!vinyl.hidden&&vinyl.level>0){fprintf(stderr,"PASS VINYL %.3f\n",vinyl.level);[NSApp terminate:nil];}
            return;
        }
        if(!state.paused){setValue(Pause,1);return;}
        if(!addCaption(@"1\n00:00:00,000 --> 00:00:02,000\nTest\n",@"QA.srt")){fprintf(stderr,"FAIL CAPTION\n");[NSApp terminate:nil];return;}
        phase++;return;
    }
    if(phase==1&&state.ready){
        for(NSDictionary *row in trackRows(NO))if([row[@"selected"] boolValue]&&[row[@"external"] boolValue]){
            fprintf(stderr,"PASS EXTERNAL at %.3f s\n",NSProcessInfo.processInfo.systemUptime-start);
            [self sendCurrent:[sourceMenu itemWithTitle:@"Quick Note…"]];phase++;return;
        }
    }
    if(phase==2&&!service&&window.visible&&state.paused&&fabs(state.time-1.25)<.2){
        fprintf(stderr,"PASS STUDIO RETURN %.3f\n",state.time);[NSApp terminate:nil];
    }
    return;
}
