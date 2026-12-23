#import "FX.h"
int main(int argc,char **argv){@autoreleasepool{
    if(argc!=3)return 2;
    id<MTLDevice> gpu=MTLCreateSystemDefaultDevice();
    id<MTLCommandQueue> queue=[gpu newCommandQueue];
    id<MTLRenderPipelineState> pipe=fxBuild(gpu,@(argv[1]));
    NSUInteger w=1920,h=1080;
    NSData *raw=[NSData dataWithContentsOfFile:@(argv[2])];
    if(!pipe||raw.length!=w*h*4)return 3;
    MTLTextureDescriptor *d=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm width:w height:h mipmapped:NO];
    d.storageMode=MTLStorageModeShared;d.usage=MTLTextureUsageShaderRead|MTLTextureUsageRenderTarget;
    id<MTLTexture> src=[gpu newTextureWithDescriptor:d],dst=[gpu newTextureWithDescriptor:d];
    MTLRegion rect=MTLRegionMake2D(0,0,w,h);
    [src replaceRegion:rect mipmapLevel:0 withBytes:raw.bytes bytesPerRow:w*4];
    NSMutableArray *results=[NSMutableArray array];
    FXSettings modes[]={{0,5,1},{1,5,1},{2,5,1},{3,5,1},{3,5,1},{3,6,1},{3,6,0}};
    for(int k=0;k<7;k++){
        double total=0;
        for(int i=0;i<9;i++){
            id<MTLCommandBuffer> cmd=[queue commandBuffer];
            BOOL applied=fxEncode(cmd,pipe,src,dst,modes[k]);
            if(applied!=(k>0&&k<6))return 4;
            if(!applied){
                id<MTLBlitCommandEncoder> b=[cmd blitCommandEncoder];
                [b copyFromTexture:src toTexture:dst];[b endEncoding];
            }
            [cmd commit];[cmd waitUntilCompleted];
            if(cmd.status!=MTLCommandBufferStatusCompleted)return 5;
            if(i)total+=(cmd.GPUEndTime-cmd.GPUStartTime)*1000;
        }
        NSMutableData *out=[NSMutableData dataWithLength:raw.length];
        [dst getBytes:out.mutableBytes bytesPerRow:w*4 fromRegion:rect mipmapLevel:0];
        printf("case %d mean GPU %.3f ms\n",k,total/8);
        if([out isEqual:raw]!=(k==0||k==6))return 6;
        if(k==4&&![out isEqual:results[3]])return 7;
        if(k!=4&&k!=6&&[results containsObject:out])return 8;
        [results addObject:out];
    }
    puts("PASS");
    return 0;
}}
