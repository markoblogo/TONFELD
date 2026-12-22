// Only the staged Reader snapshot is read. Offsets are UTF-16 in both readers.
static NSDictionary *legacyBook(NSString *file,NSDictionary *book){
    NSData *data=[NSData dataWithContentsOfFile:file];
    if(!data||data.length>16*1024*1024)return nil;
    id doc=[NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
    if(![doc isKindOfClass:NSDictionary.class]||![doc[@"books"] isKindOfClass:NSDictionary.class])return nil;
    id old=doc[@"books"][book[@"legacy"]];
    if(![old isKindOfClass:NSDictionary.class]||![book[@"version"] isEqual:old[@"version"]])return nil;
    NSString *text=book[@"text"];
    for(NSString *key in @[@"position",@"mark"]){
        id n=old[key];
        if([key isEqual:@"mark"]&&(!n||n==NSNull.null))continue;
        if(![n isKindOfClass:NSNumber.class]||CFGetTypeID((__bridge CFTypeRef)n)==CFBooleanGetTypeID()||
           [n doubleValue]!=[n unsignedIntegerValue]||[n unsignedIntegerValue]>text.length)return nil;
        NSUInteger i=[n unsignedIntegerValue];
        if(i<text.length&&CFStringIsSurrogateLowCharacter([text characterAtIndex:i]))return nil;
    }
    return old;
}
