// Fixed size RGBA frames on stdin/stdout. Only one frame is in flight.
#define TF_STUDIO_RGBA
#import "FX.h"
int main(int argc,char **argv){@autoreleasepool{
    if(argc!=7)return 2;
    int w=atoi(argv[1]),h=atoi(argv[2]),mode=atoi(argv[3]),strength=atoi(argv[4]);
    int num=atoi(argv[5]),den=atoi(argv[6]);
    if(w<1||w>1920||h<1||h>1920||mode<1||mode>7||strength<1||strength>100||num<=0||den<=0)return 2;
    id<MTLDevice> gpu=MTLCreateSystemDefaultDevice();
    NSString *dir=[@(argv[0]) stringByDeletingLastPathComponent];
    id<MTLRenderPipelineState> pipe=fxBuild(gpu,[dir stringByAppendingPathComponent:@"effects.metal"]);
    id<MTLCommandQueue> queue=[gpu newCommandQueue];
    MTLTextureDescriptor *d=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatRGBA8Unorm width:w height:h mipmapped:NO];
    d.storageMode=MTLStorageModeShared;d.usage=MTLTextureUsageShaderRead|MTLTextureUsageRenderTarget;
    id<MTLTexture> src=[gpu newTextureWithDescriptor:d],dst=[gpu newTextureWithDescriptor:d];
    if(!src||!dst||!pipe||!queue)return 3;
    MTLRegion rect=MTLRegionMake2D(0,0,w,h);
    size_t bytes=w*h*4;
    NSMutableData *data=[NSMutableData dataWithLength:bytes];
    for(uint64_t frame=0;;frame++){@autoreleasepool{
        size_t n=fread(data.mutableBytes,1,bytes,stdin);
        if(n!=bytes)return !n&&feof(stdin)?0:4;
        [src replaceRegion:rect mipmapLevel:0 withBytes:data.bytes bytesPerRow:w*4];
        FXSettings cfg={mode,(uint32_t)((frame*30*den+num/2)/num),strength/100.f};
        id<MTLCommandBuffer> cmd=[queue commandBuffer];
        if(!fxEncode(cmd,pipe,src,dst,cfg))return 5;
        [cmd commit];[cmd waitUntilCompleted];
        if(cmd.status!=MTLCommandBufferStatusCompleted)return 6;
        [dst getBytes:data.mutableBytes bytesPerRow:w*4 fromRegion:rect mipmapLevel:0];
        if(fwrite(data.bytes,1,bytes,stdout)!=bytes||fflush(stdout))return 7;
    }}
}}
