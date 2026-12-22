-(void)setupLibraryTools {
    coverView=[[NSImageView alloc]initWithFrame:NSMakeRect(282,4,30,30)];
    coverView.imageScaling=NSImageScaleProportionallyUpOrDown;[board addSubview:coverView];
    tally.frame=NSMakeRect(318,10,NSWidth(board.bounds)-358,17);
}
-(void)tableViewSelectionDidChange:(NSNotification*)note {
    NSUInteger ticket=++coverTicket;
    coverView.image=nil;
    NSString *key=[shelf row:[self selection]][@"coverKey"];
    if(![key isKindOfClass:NSString.class]||key.length!=64||[key rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@"0123456789abcdef"].invertedSet].location!=NSNotFound)return;
    NSString *path=[shelf.path.stringByDeletingLastPathComponent stringByAppendingPathComponent:[NSString stringWithFormat:@"local-artwork/%@.bin",key]];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
        CGImageSourceRef src=CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path],NULL);
        if(!src)return;
        CGImageRef img=CGImageSourceCreateThumbnailAtIndex(src,0,(__bridge CFDictionaryRef)@{(__bridge NSString*)kCGImageSourceCreateThumbnailFromImageAlways:@YES,(__bridge NSString*)kCGImageSourceThumbnailMaxPixelSize:@64});
        CFRelease(src);
        if(img)dispatch_async(dispatch_get_main_queue(),^{
            if(ticket==self->coverTicket)self->coverView.image=[[NSImage alloc]initWithCGImage:img size:NSZeroSize];
            CGImageRelease(img);
        });
    });
}
-(void)rememberFolder:(NSString*)path {
    NSArray *roots=shelf.data[@"previewFolders"];
    if(![roots isKindOfClass:NSArray.class])roots=@[];
    shelf.data[@"previewFolders"]=uniqueItems([roots arrayByAddingObject:path]);
}
-(void)refreshLibrary:(id)sender {
    if(shelf.blocked){[self notice:@"Library is read only"];return;}
    NSMutableOrderedSet *roots=[NSMutableOrderedSet orderedSet];
    for(NSDictionary *r in shelf.library[@"roots"])if([r[@"path"] isKindOfClass:NSString.class])[roots addObject:r[@"path"]];
    NSArray *extra=shelf.data[@"previewFolders"];
    if([extra isKindOfClass:NSArray.class])for(id path in extra)if([path isKindOfClass:NSString.class])[roots addObject:path];
    if(!roots.count){[self notice:@"Add a folder first"];return;}
    NSMutableDictionary *old=[NSMutableDictionary dictionary];
    for(NSString *key in [shelf catalog]){
        NSDictionary *row=[shelf row:key];if(row)old[key]=row;
    }
    NSUInteger token=++scanID;
    [self notice:@"Refreshing library…"];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
        NSMutableDictionary *found=[NSMutableDictionary dictionary];
        NSMutableSet *missing=[NSMutableSet set];
        BOOL partial=NO;
        for(NSString *path in roots){
            if(!path.isAbsolutePath||[path isEqual:@"/"]||[path isEqual:NSHomeDirectory()]){partial=YES;continue;}
            struct stat st;
            if(lstat(path.fileSystemRepresentation,&st)||!S_ISDIR(st.st_mode)){partial=YES;continue;}
            NSArray *rows=inspectPaths(@[path],YES);
            if(!rows){partial=YES;continue;}
            for(NSDictionary *row in rows)found[row[@"filePath"]]=row;
        }
        for(NSString *key in old){
            NSDictionary *r=old[key],*fresh=found[r[@"filePath"]];
            if(!fresh|| (r[@"signature"]?![fresh[@"signature"] isEqual:r[@"signature"]]:
                (![fresh[@"size"] isEqual:r[@"size"]]||fabs([fresh[@"mtimeMs"] doubleValue]-[r[@"mtimeMs"] doubleValue])>=.001)))[missing addObject:key];
        }
        dispatch_async(dispatch_get_main_queue(),^{
            if(token!=self->scanID||!self->attached)return;
            NSArray *rows=[found.allValues sortedArrayUsingComparator:^NSComparisonResult(NSDictionary *a,NSDictionary *b){return [a[@"filePath"] compare:b[@"filePath"]];}];
            NSArray *keys=[self->shelf registerRows:rows];
            NSMutableOrderedSet *ids=[NSMutableOrderedSet orderedSetWithArray:self->shelf.data[@"media"]];
            for(NSString *key in keys)if(!self->shelf.library[@"entries"][key])[ids addObject:key];
            self->shelf.data[@"media"]=[ids.array mutableCopy];
            if([self persist]){
                self->offline=missing;[self filterShelf:nil];
                [self notice:[NSString stringWithFormat:@"%@ · %lu offline or changed",partial?@"Partial scan":@"Refreshed",missing.count]];
            }
        });
    });
}
