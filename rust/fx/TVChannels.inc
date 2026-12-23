// Stable per-channel WebKit stores. QA never opens a personal store.
static NSUserDefaults *tvDefaults(void){
    static NSUserDefaults *d;
    if(!d)d=[[NSUserDefaults alloc]initWithSuiteName:testing&&getenv("TF_TV_STORAGE")?@"xyz.abvx.tonfeld.tv.storage046f1":testing?@"xyz.abvx.tonfeld.tv.qa046f1":@"xyz.abvx.tonfeld.tv.preview046f1"];
    return d;
}
static WKWebsiteDataStore *channelStore(NSInteger n){
    static WKWebsiteDataStore *stores[4];
    if(stores[n])return stores[n];
    NSString *key=[NSString stringWithFormat:@"profile.%ld",(long)n];
    NSUUID *uuid=[[NSUUID alloc]initWithUUIDString:[tvDefaults() stringForKey:key]?:@""];
    if(!uuid){
        uuid=[NSUUID UUID];
        [tvDefaults() setObject:uuid.UUIDString forKey:key];
    }
    return stores[n]=[WKWebsiteDataStore dataStoreForIdentifier:uuid];
}
static NSArray *sites(void){
    return @[@"",@"https://www.youtube.com/",@"https://www.netflix.com/",@"https://rezka-ua.tv/"];
}
static BOOL saveable(NSString *s){
    if(![s isKindOfClass:NSString.class]||!s.length)return NO;
    if([sites() containsObject:s])return YES;
    return tvStream(s)&&![NSURL URLWithString:s].query;
}
static NSArray *savedChannels(void){
    NSMutableArray *out=[NSMutableArray array];
    for(NSString *s in [tvDefaults() arrayForKey:@"favorites"])
        if(saveable(s)&&![out containsObject:s])[out addObject:s];
    return out;
}
static void toggleChannel(NSString *s){
    if(!saveable(s))return;
    NSMutableArray *list=[savedChannels() mutableCopy];
    if([list containsObject:s])[list removeObject:s];else [list addObject:s];
    [tvDefaults() setObject:list forKey:@"favorites"];
}
