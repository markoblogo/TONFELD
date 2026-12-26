#define main player_main
#import "../r3c/player.m"
#undef main
int main(void){@autoreleasepool{
    [NSApplication sharedApplication];
    NSString *root=[NSTemporaryDirectory() stringByAppendingPathComponent:NSUUID.UUID.UUIDString];
    NSFileManager *fm=NSFileManager.defaultManager;
    if(![fm createDirectoryAtPath:root withIntermediateDirectories:NO attributes:nil error:nil])return 1;
    root=root.stringByResolvingSymlinksInPath;
    BookPane *pane=[[BookPane alloc]initWithFrame:NSMakeRect(0,0,800,400) profile:root];
    Shell *shell=[Shell new];
    [shell setValue:pane forKey:@"reading"];
    NSArray *types=[NSDictionary dictionaryWithContentsOfFile:@"release/player.plist"][@"CFBundleDocumentTypes"];
    NSArray *ext=[types lastObject][@"CFBundleTypeExtensions"];
    if(ext.count!=20||pane.page.editable||[ext containsObject:@"ts"])return 2;
    NSString *sample=@"# Пример\n  echo 'read only'\n";
    for(NSString *suffix in [ext arrayByAddingObjectsFromArray:@[@"ts",@"MD",@"bad.json",@"wrong.exe"]]){
        NSString *file=[root stringByAppendingPathComponent:[@"sample." stringByAppendingString:suffix]];
        BOOL bad=[suffix hasPrefix:@"bad."]||[suffix hasPrefix:@"wrong."];
        NSData *bytes=[suffix hasPrefix:@"bad."]?[NSData dataWithBytes:"x\0y" length:3]:[sample dataUsingEncoding:NSUTF8StringEncoding];
        if(![bytes writeToFile:file atomically:YES])return 3;
        pane.page.string=@"";
        if([suffix isEqual:@"ts"]||bad)[pane openDocumentPath:file];
        else [shell openPaths:@[file] folder:NO];
        NSDate *end=[NSDate dateWithTimeIntervalSinceNow:1];
        while(pane.busy && end.timeIntervalSinceNow>0)
            [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.005]];
        if(pane.busy||!(bad?[pane.page.string hasPrefix:@"Cannot read"]:[pane.page.string isEqual:sample])
           || ![[NSData dataWithContentsOfFile:file] isEqual:bytes]){NSLog(@"Failed %@ %@ %@",suffix,root,pane.page.string);return 4;}
    }
    [fm removeItemAtPath:root error:nil];
    puts("PASS 20 routes + uppercase MD + explicit TS + 2 rejections; unchanged bytes");
}return 0;}
