#include "tracks.h"
static NSString *column(mpv_handle *h,int row,NSString *field){
    NSString *key=[NSString stringWithFormat:@"track-list/%d/%@",row,field];
    char *value=mpv_get_property_string(h,key.UTF8String);
    if(!value)return @"";
    NSString *result=[NSString stringWithUTF8String:value];
    mpv_free(value);
    return result?:@"";
}
-(NSArray*)rows:(BOOL)audio {
    NSMutableArray *result=[NSMutableArray array];
    if(!loaded||!mp||stopped)return result;
    int count=num(mp,"track-list/count");
    for(int i=0;i<count;i++){
        if(![column(mp,i,@"type") isEqual:audio?@"audio":@"sub"])continue;
        NSInteger ident=column(mp,i,@"id").integerValue;
        if(ident<1)continue;
        NSMutableArray *parts=[NSMutableArray array];
        for(NSString *field in @[@"lang",@"title",@"codec"]){
            NSString *v=column(mp,i,field);
            if(!v.length)continue;
            v=[[v componentsSeparatedByCharactersInSet:NSCharacterSet.controlCharacterSet] componentsJoinedByString:@" "];
            if(v.length>64)v=[v substringWithRange:[v rangeOfComposedCharacterSequencesForRange:NSMakeRange(0,64)]];
            [parts addObject:[field isEqual:@"lang"]?v.uppercaseString:v];
        }
        if([column(mp,i,@"forced") isEqual:@"yes"])[parts addObject:@"Forced"];
        NSString *title=[NSString stringWithFormat:@"%ld  %@",ident,[parts componentsJoinedByString:@" · "]];
        [result addObject:@{@"id":@(ident),@"label":title,@"selected":@([column(mp,i,@"selected") isEqual:@"yes"]),@"external":@([column(mp,i,@"external") isEqual:@"yes"])}];
    }
    return result;
}
-(BOOL)selectAudio:(BOOL)audio ident:(NSInteger)ident{
    if(!mp||!loaded||stopped)return NO;
    BOOL valid=ident==0&&num(mp,"width")>0;
    for(NSDictionary *row in [self rows:audio])if([row[@"id"] integerValue]==ident)valid=YES;
    return valid&&mpv_set_property_string(mp,audio?"aid":"sid",ident?@(ident).stringValue.UTF8String:"no")>=0;
}
-(BOOL)appendText:(NSString*)text name:(NSString*)name{
    if(!loaded||!mp||!text.length||!name.length)return NO;
    for(NSDictionary *item in captions)
        if([item[@"text"] isEqual:text])return [self selectAudio:NO ident:[item[@"id"] integerValue]];
    if(captions.count>=8)return NO;
    NSString *data=[@"memory://" stringByAppendingString:text];
    const char *args[]={"sub-add",data.UTF8String,"select",name.UTF8String,NULL};
    if(mpv_command(mp,args)<0)return NO;
    for(NSDictionary *row in [self rows:NO]){
        if([row[@"external"] boolValue]&&[row[@"selected"] boolValue]){
            [captions addObject:@{@"text":text,@"name":name,@"id":row[@"id"]}];
            return YES;
        }
    }
    return NO;
}
-(void)restoreTracks{
    NSArray *previous=captions;
    captions=[NSMutableArray array];
    BOOL ok=YES;
    for(NSDictionary *item in previous){
        if(![self appendText:item[@"text"] name:item[@"name"]])ok=NO;
    }
    for(NSString *key in @[@"aid",@"sid",@"audio-delay",@"sub-delay"]){
        NSString *value=restoreChoices[key];
        if(!ok&&[key isEqual:@"sid"])value=@"no";
        if(value&&mpv_set_property_string(mp,key.UTF8String,value.UTF8String)<0)ok=NO;
    }
    if(!ok)host.window.title=@"TONFELD   /   Track restoration incomplete";
    restoreChoices=nil;
}
-(NSInteger)delay:(BOOL)audio{return llround(num(mp,audio?"audio-delay":"sub-delay")*1000);}
-(BOOL)changeDelay:(BOOL)audio ms:(NSInteger)ms{
    if(!loaded||ms< -30000||ms>30000)return NO;
    double seconds=ms/1000.;
    return mpv_set_property(mp,audio?"audio-delay":"sub-delay",MPV_FORMAT_DOUBLE,&seconds)>=0;
}
NSArray *trackRows(BOOL audio){return [active rows:audio];}
BOOL chooseTrack(BOOL audio,NSInteger ident){return [active selectAudio:audio ident:ident];}
NSInteger delayMs(BOOL audio){return [active delay:audio];}
BOOL setDelayMs(BOOL audio,NSInteger value){return [active changeDelay:audio ms:value];}
BOOL addCaption(NSString *text,NSString *name){return [active appendText:text name:name];}
void simulateLoss(void){if(getenv("TF_R3D_TEST"))[active recover];}
-(BOOL)captionDecoded{
    if(!getenv("TF_R3D_TEST")||!cpu||!loaded)return NO;
    char *value=mpv_get_property_string(mp,"sub-text");
    BOOL ok=value&&strstr(value,"Bonjour");
    mpv_free(value);return ok;
}
BOOL testCaption(void){return [active captionDecoded];}
#ifdef TF_R3E
-(NSArray*)chapterRows{
    NSMutableArray *out=[NSMutableArray array];
    if(!mp||!loaded||stopped)return out;
    int count=num(mp,"chapter-list/count");
    for(int i=0;i<count&&i<4096;i++){
        NSString *base=[NSString stringWithFormat:@"chapter-list/%d/",i];
        double sec=num(mp,[base stringByAppendingString:@"time"].UTF8String);
        if(!isfinite(sec)||sec<0||sec>1e10)continue;
        char *title=mpv_get_property_string(mp,[base stringByAppendingString:@"title"].UTF8String);
        NSString *name=title?[NSString stringWithUTF8String:title]:nil;
        mpv_free(title);
        if(!name.length)name=[NSString stringWithFormat:@"Chapter %d",i+1];
        name=[[name componentsSeparatedByCharactersInSet:NSCharacterSet.controlCharacterSet] componentsJoinedByString:@" "];
        if(name.length>70)name=[name substringWithRange:[name rangeOfComposedCharacterSequencesForRange:NSMakeRange(0,70)]];
        [out addObject:@{@"ms":@(llround(sec*1000)),@"name":name}];
    }
    return [out sortedArrayUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"ms" ascending:YES]]];
}
NSArray *mediaChapters(void){return [active chapterRows];}
#endif
