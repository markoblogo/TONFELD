// Managed, aligned 800 ms MPEG-TS segments. Preview uses an explicit loopback
// origin only. All I/O occurs on libmpv's reader thread, never the main queue.
#include <mpv/stream_cb.h>
typedef struct { uint32_t fast,slow,last,good,current; } TFNetwork;
extern int tf_network_next(TFNetwork *,unsigned,unsigned,unsigned);
static atomic_uint qualityMode;
// Limit prefetch on the four-second VOD test ladder to one segment
// until playback begins. Bound the wait for demuxers needing more input.
static atomic_bool vodStarted;
void tfPlaybackStarted(void){atomic_store(&vodStarted,true);}
void tfQualityMode(unsigned mode){if(mode<=2)atomic_store(&qualityMode,mode);}
unsigned tfGetQualityMode(void){return atomic_load(&qualityMode);}
@interface TFReader:NSObject<NSURLSessionTaskDelegate> {
@public
    TFNetwork network;
    NSUInteger segment,offset;
    NSData *chunk;
    NSURLSession *session;
    atomic_bool cancelled;
    unsigned port,bytes,elapsed;
}
@end
@implementation TFReader
-(void)URLSession:(NSURLSession*)s task:(NSURLSessionTask*)task willPerformHTTPRedirection:(NSHTTPURLResponse*)response newRequest:(NSURLRequest*)r completionHandler:(void (^)(NSURLRequest*))done{done(nil);}
@end
static int64_t feedRead(void *cookie,char *dst,uint64_t capacity){
 @autoreleasepool {
    TFReader *r=(__bridge TFReader*)cookie;
    if(!capacity||atomic_load(&r->cancelled))return 0;
    if(r->offset==r->chunk.length){
        BOOL vod=getenv("TF047_WEB")!=NULL;
        if(r->segment>=(vod?2:9))return 0;
        if(vod&&r->segment){
            for(int i=0;i<80&&!atomic_load(&vodStarted);i++){
                if(atomic_load(&r->cancelled))return 0;
                [NSThread sleepForTimeInterval:.02];
            }
        }
        unsigned mode=tfGetQualityMode();
        int level=tf_network_next(&r->network,r->bytes,r->elapsed,mode);
        if(!level)return -1;
        if(vod){
            // Angel One exposes a different ladder. Text preference requests
            // the highest tested rendition, with a downgrade on slow links.
            unsigned kbps=r->network.last;
            if(mode==2||(mode==1&&kbps>=3000))level=480;
            else level=level==1080?480:level==720?360:240;
        }
        NSUInteger limit=vod?4194304:1048576;
        // Discard at most one partial segment before releasing bytes to mpv.
        for(int attempt=0;attempt<2;attempt++){
            BOOL replace=NO;
            NSURL *url=[NSURL URLWithString:[NSString stringWithFormat:@"http://127.0.0.1:%u/%d-%lu.ts",r->port,abs(level),(unsigned long)r->segment]];
            dispatch_semaphore_t gate=dispatch_semaphore_create(0);
            __block NSData *received=nil;
            NSURLSessionDataTask *task=[r->session dataTaskWithURL:url completionHandler:^(NSData *data,NSURLResponse *res,NSError *error){
                if(!error&&[(NSHTTPURLResponse*)res statusCode]==200&&data.length>=188&&data.length<=limit&&data.length%188==0&&((const uint8_t*)data.bytes)[0]==0x47)received=data;
                dispatch_semaphore_signal(gate);
            }];
            double start=CACurrentMediaTime();
            [task resume];
            while(dispatch_semaphore_wait(gate,dispatch_time(DISPATCH_TIME_NOW,50*NSEC_PER_MSEC))){
                if(atomic_load(&r->cancelled)||CACurrentMediaTime()-start>5){[task cancel];return -1;}

                double seconds=CACurrentMediaTime()-start;
                int64_t n=task.countOfBytesReceived;
                if(n>limit){[task cancel];return -1;}
                if(!attempt&&level==1080&&n>=16384&&seconds>.15&&n*8/seconds<1800000&&
                   task.countOfBytesExpectedToReceive-n>120000){
                    int next=tf_network_next(&r->network,(unsigned)n,(unsigned)(seconds*1e6),tfGetQualityMode());
                    // A partial sample includes request latency and packet rounding.
                    // Give text one 720p segment before falling below its floor.
                    if(mode==1&&next==360&&r->network.last>=700)next=720;
                    if(next&&abs(next)<level){
                        fprintf(stderr,"RESELECT %lu %d -> %d after %.3f s\n",(unsigned long)r->segment,level,next,seconds);
                        [task cancel];level=next;replace=YES;break;
                    }
                }
            }
            if(replace)continue;
            if(!received||atomic_load(&r->cancelled))return -1;
            r->elapsed=MAX(1,(unsigned)((CACurrentMediaTime()-start)*1e6));
            r->bytes=(unsigned)received.length;
            fprintf(stderr,"ABR %lu mode=%u height=%d kbps=%u us=%u\n",(unsigned long)r->segment,mode,level,(unsigned)((uint64_t)r->bytes*8000/r->elapsed),r->elapsed);
            r->segment++;r->chunk=received;r->offset=0;
            break;
        }
    }
    NSUInteger len=MIN(capacity,r->chunk.length-r->offset);
    memcpy(dst,(const uint8_t*)r->chunk.bytes+r->offset,len);
    r->offset+=len;
    return len;
 }
}
static void feedCancel(void *cookie){
    TFReader *r=(__bridge TFReader*)cookie;
    atomic_store(&r->cancelled,true);
}
static void feedClose(void *cookie){
    TFReader *r=(__bridge_transfer TFReader*)cookie;
    [r->session invalidateAndCancel];
}
static int feedOpen(void *unused,char *uri,mpv_stream_cb_info *info){
    if(strcmp(uri,"tfabr://screen.ts")||!getenv("TF047_STREAM"))return MPV_ERROR_LOADING_FAILED;
    int port=atoi(getenv("TF047_STREAM"));
    if(port<1024||port>65535)return MPV_ERROR_LOADING_FAILED;
    @autoreleasepool{
        TFReader *r=[TFReader new];r->port=port;atomic_init(&r->cancelled,false);atomic_store(&vodStarted,false);
        NSURLSessionConfiguration *cfg=NSURLSessionConfiguration.ephemeralSessionConfiguration;
        cfg.URLCache=nil;cfg.HTTPCookieStorage=nil;cfg.URLCredentialStorage=nil;cfg.connectionProxyDictionary=@{};
        r->session=[NSURLSession sessionWithConfiguration:cfg delegate:r delegateQueue:nil];
        *info=(mpv_stream_cb_info){.cookie=(__bridge_retained void*)r,.read_fn=feedRead,.close_fn=feedClose,.cancel_fn=feedCancel};
    }
    return 0;
}
