#import <AppKit/AppKit.h>
extern BOOL tf_validate(const void *,size_t,bool);
extern char *tf_inspect(const char *);
extern void tf_free(char *);
extern void tf_expect(const char *);

static id decodeData(NSData *data){
    return data?[NSJSONSerialization JSONObjectWithData:data options:NSJSONReadingMutableContainers error:nil]:nil;
}
static NSArray *uniqueItems(NSArray *a){
    return [NSOrderedSet orderedSetWithArray:a].array;
}
static BOOL supported(NSString *path){
    static NSSet *types;static dispatch_once_t once;
    dispatch_once(&once,^{types=[NSSet setWithArray:[@"mp3 wav flac m4a aac ogg opus aiff aif mp4 m4v mov mkv webm avi ts mts m2ts wma mka ac3 mpg mpeg flv wmv ogv 3gp vob gif" componentsSeparatedByString:@" "]];});
    return [types containsObject:path.pathExtension.lowercaseString];
}
static NSArray *inspectPaths(NSArray *paths,BOOL folder){
    NSMutableArray *out=[NSMutableArray array];
    id<NSFastEnumeration> scan=paths;
    if(folder)scan=[NSFileManager.defaultManager enumeratorAtURL:[NSURL fileURLWithPath:paths.firstObject] includingPropertiesForKeys:@[NSURLIsSymbolicLinkKey] options:NSDirectoryEnumerationSkipsHiddenFiles|NSDirectoryEnumerationSkipsPackageDescendants errorHandler:nil];
    NSUInteger count=0;
    for(id item in scan){
        if(++count>50000||out.count>=5000)return nil;
        @autoreleasepool {
            NSString *p=folder?[item path]:item;
            if(!supported(p)){if(!folder)return nil;continue;}
            if(folder){
                NSNumber *link=nil;
                if(![item getResourceValue:&link forKey:NSURLIsSymbolicLinkKey error:nil]||link.boolValue)continue;
            }
            char *raw=tf_inspect(p.fileSystemRepresentation);
            if(!raw){if(!folder)return nil;continue;}
            NSDictionary *row=decodeData([NSData dataWithBytes:raw length:strlen(raw)]);
            tf_free(raw);
            if(row)[out addObject:row];
        }
    }
    return out;
}
@interface Shelf:NSObject
@property(copy) NSString *path;
@property(strong) NSDictionary *library;
@property(strong) NSMutableDictionary *data;
@property(strong) NSData *saved;
@property BOOL blocked;
@end
@implementation Shelf
-(instancetype)initAt:(NSString*)dir{
    if(!(self=[super init]))return nil;
    _path=[dir stringByAppendingPathComponent:@"local-playlists-v1.json"];
    NSString *lib=[dir stringByAppendingPathComponent:@"local-library-v1.json"];
    _library=@{@"entries":@{},@"roots":@[]};
    for(NSString *p in @[lib,_path]){
        BOOL isLib=[p isEqual:lib];
        NSError *err=nil;
        NSDictionary *attrs=[NSFileManager.defaultManager attributesOfItemAtPath:p error:&err];
        if(!attrs&&err.code==NSFileReadNoSuchFileError)continue;
        if(!attrs||![attrs.fileType isEqual:NSFileTypeRegular]||attrs.fileSize>(isLib?16:4)*1024*1024){_blocked=YES;break;}
        NSData *bytes=[NSData dataWithContentsOfFile:p];
        if(!tf_validate(bytes.bytes,bytes.length,isLib)){_blocked=YES;break;}
        if(isLib)_library=decodeData(bytes);else _saved=bytes;
    }
    if(!_saved)_saved=[NSJSONSerialization dataWithJSONObject:@{@"schema":@1,@"queue":NSNull.null,@"playlists":@[]} options:0 error:nil];
    [self restore];return self;
}
-(void)restore{
    _data=decodeData(_saved);
    BOOL implicitQueue=![_data[@"queue"] isKindOfClass:NSArray.class];
    for(NSString *k in @[@"favorites",@"recent",@"media",@"playlists",@"queue"]){
        if(![_data[k] isKindOfClass:NSArray.class])_data[k]=[NSMutableArray array];
    }
    for(NSString *k in @[@"labels",@"files"])
        if(![_data[k] isKindOfClass:NSDictionary.class])_data[k]=[NSMutableDictionary dictionary];
    if(implicitQueue)
        _data[@"queue"]=[[self catalog] mutableCopy];
}
-(NSArray*)catalog{
    NSMutableOrderedSet *keys=[NSMutableOrderedSet orderedSet];
    NSDictionary *entries=_library[@"entries"];
    for(NSDictionary *root in _library[@"roots"]){
        if([root[@"trackIds"] isKindOfClass:NSArray.class])
            for(id key in root[@"trackIds"])if([key isKindOfClass:NSString.class]&&entries[key])[keys addObject:key];
    }
    [keys addObjectsFromArray:[entries.allKeys sortedArrayUsingSelector:@selector(compare:)]];
    [keys addObjectsFromArray:_data[@"media"]];
    return keys.array;
}
-(NSDictionary*)row:(NSString*)key{
    if(!key)return nil;
    return _library[@"entries"][key]?:_data[@"files"][key];
}
-(NSString*)title:(NSString*)key{
    NSDictionary *row=[self row:key];
    id title=row[@"title"]?:_data[@"labels"][key][@"title"];
    return [title isKindOfClass:NSString.class]&&[title length]?title:([row[@"filePath"] lastPathComponent]?:@"Unavailable");
}
-(NSString*)artist:(NSString*)key{
    id s=[self row:key][@"artist"]?:_data[@"labels"][key][@"artist"];
    return [s isKindOfClass:NSString.class]?s:@"";
}
-(NSString*)expected:(NSString*)key{
    NSDictionary *r=[self row:key];
    if(!r)return nil;
    return r[@"signature"]?[@"file:" stringByAppendingString:r[@"signature"]]:
        [NSString stringWithFormat:@"%@:%.17g",r[@"size"],[r[@"mtimeMs"] doubleValue]];
}
-(BOOL)commit{
    if(_blocked){[self restore];return NO;}
    NSMutableSet *used=[NSMutableSet set];
    for(NSString *k in @[@"favorites",@"recent",@"queue",@"media"])[used addObjectsFromArray:_data[k]];
    for(NSDictionary *p in _data[@"playlists"])[used addObjectsFromArray:p[@"ids"]];
    for(NSString *field in @[@"files",@"labels"]){
        for(NSString *k in [_data[field] allKeys])if(![used containsObject:k])[_data[field] removeObjectForKey:k];
    }
    NSData *bytes=[NSJSONSerialization dataWithJSONObject:_data options:0 error:nil];
    if(!tf_validate(bytes.bytes,bytes.length,false)||![bytes writeToFile:_path options:NSDataWritingAtomic error:nil]){
        [self restore];return NO;
    }
    _saved=bytes;return YES;
}
-(NSArray*)registerRows:(NSArray*)rows{
    NSMutableArray *ids=[NSMutableArray array];
    NSMutableDictionary *paths=[NSMutableDictionary dictionary];
    [_library[@"entries"] enumerateKeysAndObjectsUsingBlock:^(NSString *k,NSDictionary *r,BOOL *stop){paths[r[@"filePath"]]=k;}];
    for(NSDictionary *item in rows){
        NSString *p=item[@"filePath"],*key=paths[p];
        NSDictionary *r=[self row:key];
        if(!r||![r[@"size"] isEqual:item[@"size"]]||fabs([r[@"mtimeMs"] doubleValue]-[item[@"mtimeMs"] doubleValue])>=.001){
            key=item[@"id"];
            _data[@"files"][key]=@{@"filePath":p,@"signature":item[@"signature"]};
            if(!_data[@"labels"][key])_data[@"labels"][key]=@{@"title":p.lastPathComponent,@"artist":@"",@"album":@"",@"durationSec":@0};
        }
        [ids addObject:key];
    }
    return uniqueItems(ids);
}
-(BOOL)played:(NSString*)key{
    NSMutableArray *a=_data[@"recent"];
    if(!key||[a.firstObject isEqual:key])return YES;
    [a removeObject:key];[a insertObject:key atIndex:0];
    while(a.count>50)[a removeLastObject];
    return [self commit];
}
@end
