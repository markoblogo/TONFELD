#pragma once
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#ifdef TF_STUDIO_RGBA
static const MTLPixelFormat TFPixelFormat=MTLPixelFormatRGBA8Unorm;
#else
static const MTLPixelFormat TFPixelFormat=MTLPixelFormatBGRA8Unorm;
#endif
typedef struct { uint32_t mask,tick; float strength; } FXSettings;
static id<MTLRenderPipelineState> fxBuild(id<MTLDevice> device,NSString *path){
    NSError *error=nil;
    NSString *code=[NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:&error];
    id<MTLLibrary> lib=code?[device newLibraryWithSource:code options:nil error:&error]:nil;
    if(!lib){NSLog(@"FX shader: %@",error);return nil;}
    MTLRenderPipelineDescriptor *d=[MTLRenderPipelineDescriptor new];
    d.vertexFunction=[lib newFunctionWithName:@"screen"];
    d.fragmentFunction=[lib newFunctionWithName:@"effect"];
    d.colorAttachments[0].pixelFormat=TFPixelFormat;
    id<MTLRenderPipelineState> pipeline=[device newRenderPipelineStateWithDescriptor:d error:&error];
    if(!pipeline)NSLog(@"FX pipeline: %@",error);
    return pipeline;
}
// Returns NO to use the existing bit-exact copy.
static BOOL fxEncode(id<MTLCommandBuffer> cmd,id<MTLRenderPipelineState> pipe,
                     id<MTLTexture> src,id<MTLTexture> dst,FXSettings cfg){
    if(!pipe||!cfg.mask||!(cfg.strength>0)||src.width!=dst.width||src.height!=dst.height||
       dst.pixelFormat!=TFPixelFormat||src==dst)return NO;
    cfg.strength=MIN(cfg.strength,1.f);
    MTLRenderPassDescriptor *pass=[MTLRenderPassDescriptor renderPassDescriptor];
    pass.colorAttachments[0].texture=dst;
    pass.colorAttachments[0].loadAction=MTLLoadActionDontCare;
    pass.colorAttachments[0].storeAction=MTLStoreActionStore;
    id<MTLRenderCommandEncoder> enc=[cmd renderCommandEncoderWithDescriptor:pass];
    if(!enc)return NO;
    [enc setRenderPipelineState:pipe];
    [enc setFragmentTexture:src atIndex:0];
    [enc setFragmentBytes:&cfg length:sizeof(cfg) atIndex:0];
    [enc drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];
    [enc endEncoding];
    return YES;
}
