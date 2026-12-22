extern int r3_enqueue(mpv_handle *,const char *,bool);
-(BOOL)audioSet:(NSString*)key to:(NSString*)value {
    return mp&&!stopped&&mpv_set_property_string(mp,key.UTF8String,value.UTF8String)>=0;
}
-(NSDictionary*)outputs {
    NSMutableDictionary *out=[@{@"auto":@"System default"} mutableCopy];
    mpv_node node={0};
    if(mp&&mpv_get_property(mp,"audio-device-list",MPV_FORMAT_NODE,&node)>=0){
        if(node.format==MPV_FORMAT_NODE_ARRAY)for(int i=0;i<node.u.list->num;i++){
            mpv_node item=node.u.list->values[i];
            if(item.format!=MPV_FORMAT_NODE_MAP)continue;
            NSString *key=nil,*desc=nil;
            for(int j=0;j<item.u.list->num;j++){
                mpv_node x=item.u.list->values[j];
                if(x.format!=MPV_FORMAT_STRING)continue;
                if(!strcmp(item.u.list->keys[j],"name"))key=@(x.u.string);
                if(!strcmp(item.u.list->keys[j],"description"))desc=@(x.u.string);
            }
            if([key hasPrefix:@"coreaudio/"])out[key]=desc?:key;
        }
        mpv_free_node_contents(&node);
    }
    return out;
}
-(BOOL)prepareAudio:(NSString*)path {
    if(!mp||!loaded)return NO;
    if(nextAudio){
        const char *args[]={"playlist-clear",NULL};
        if(mpv_command(mp,args)<0)return NO;
        nextAudio=nil;
    }
    if(!path)return YES;
    if(r3_enqueue(mp,path.fileSystemRepresentation,true)<0)return NO;
    nextAudio=path;
    return YES;
}
-(void)audioLoaded {
    if(getenv("TF_R3G_PCM"))fprintf(stderr,"loaded pending=%d pos=%.0f count=%.0f\n",nextAudio!=nil,num(mp,"playlist-pos"),num(mp,"playlist-count"));
    if(nextAudio&&num(mp,"playlist-pos")>0){
        file=nextAudio;nextAudio=nil;
        host.window.title=file.lastPathComponent;
        [NSNotificationCenter.defaultCenter postNotificationName:@"TFAdvance" object:file];
    }
    [NSNotificationCenter.defaultCenter postNotificationName:@"TFLoaded" object:file];
}
BOOL audioSet(NSString *k,NSString *v){return [active audioSet:k to:v];}
NSDictionary *outputs(void){return [active outputs];}
BOOL prepareAudio(NSString *p){return [active prepareAudio:p];}
