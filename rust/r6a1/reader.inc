-(void)readerMark:(NSMenuItem*)item {
    if(self.hidden||_busy||!_bookKey)return;
    NSString *key=[@"mark-" stringByAppendingString:_bookKey];
    if(item.tag==1){
        [self saveBook];
        _prefs[key]=_prefs[_bookKey];
    }else if(item.tag==2){
        if(!_prefs[key])return;
        [self pause];
        NSUInteger pos=MIN(_page.string.length,[_prefs[key] unsignedIntegerValue]);
        _page.selectedRange=NSMakeRange(pos,0);
        [_page scrollRangeToVisible:_page.selectedRange];
        _prefs[_bookKey]=@(pos);
    }else [_prefs removeObjectForKey:key];
    if(![_prefs writeToFile:_profile atomically:YES])_speedText.stringValue=@"Save failed";
}
-(BOOL)validateMenuItem:(NSMenuItem*)item {
    return !self.hidden&&!_busy&&_bookKey&&(item.tag==1||_prefs[[@"mark-" stringByAppendingString:_bookKey]]);
}
