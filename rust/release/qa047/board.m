// Test-only Node addon for the separate QA process. No general pasteboard content is read.
#import <AppKit/AppKit.h>
#import <objc/runtime.h>
#include <node_api.h>
static NSPasteboard *board;
static NSInteger initial;
static IMP original;
static NSPasteboard *privateBoard(id self,SEL sel){return board;}
static NSPasteboard *systemBoard(void){
 return ((NSPasteboard *(*)(id,SEL))original)([NSPasteboard class],@selector(generalPasteboard));
}
static napi_value readBoard(napi_env env,napi_callback_info info){
 @autoreleasepool {
    napi_value value;
    if(!board || [NSPasteboard generalPasteboard]!=board || board==systemBoard()){
      napi_throw_error(env,NULL,"Isolation unavailable");return NULL;
    }
    NSString *s=[board stringForType:NSPasteboardTypeString]?:@"";
    napi_create_string_utf8(env,[s UTF8String],NAPI_AUTO_LENGTH,&value);
    return value;
 }
}
static napi_value unchanged(napi_env env,napi_callback_info info){
 napi_value value;napi_get_boolean(env,systemBoard().changeCount==initial,&value);return value;
}
static void cleanup(void *p){
 method_setImplementation(class_getClassMethod([NSPasteboard class],@selector(generalPasteboard)),original);
 [board releaseGlobally];
}
NAPI_MODULE_INIT(){
 if(![NSThread isMainThread]||board||![[NSProcessInfo processInfo].environment[@"TF_PRIVATE_TEST"] isEqualToString:@"047D1"]){
    napi_throw_error(env,NULL,"QA only");return NULL;
 }
 board=[NSPasteboard pasteboardWithUniqueName];
 if(!board||[board isEqual:NSPasteboard.generalPasteboard]){napi_throw_error(env,NULL,"No test board");return NULL;}
 initial=NSPasteboard.generalPasteboard.changeCount;
 original=method_setImplementation(class_getClassMethod([NSPasteboard class],@selector(generalPasteboard)),(IMP)privateBoard);
 napi_add_env_cleanup_hook(env,cleanup,NULL);
 napi_property_descriptor props[]={{"read",NULL,readBoard,NULL,NULL,NULL,napi_default,NULL},{"unchanged",NULL,unchanged,NULL,NULL,NULL,napi_default,NULL}};
 napi_define_properties(env,exports,2,props);
 return exports;
}
