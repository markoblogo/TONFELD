#include <metal_stdlib>
using namespace metal;
struct Settings { uint mask, tick; float strength; };
vertex float4 screen(uint i [[vertex_id]]) {
    return float4(i==1?3.0:-1.0,i==2?3.0:-1.0,0,1);
}
float noise(uint x) {
    x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15;
    return float(x & 65535u)/65535.0 - 0.5;
}
fragment float4 effect(float4 p [[position]], texture2d<float> src [[texture(0)]],
                       constant Settings &s [[buffer(0)]]) {
    constexpr sampler lin(coord::pixel,filter::linear,address::clamp_to_edge);
    float4 raw=src.read(uint2(p.xy));
    float2 size=float2(src.get_width(),src.get_height());
    float2 uv=p.xy/size;
    float3 c=raw.rgb;
    if(s.mask==1u||s.mask==3u){
        float band=fract(uv.y-float(s.tick%240u)/240.0+0.12);
        float tear=1.0-smoothstep(0.0,0.023,abs(band-0.5));
        uint line=uint(uv.y*540)+s.tick*811u;
        float dx=(noise(line)*(0.65+14*tear)+sin(uv.y*17+s.tick*0.1))*size.x/1080;
        float2 at=p.xy+float2(dx,0);
        float3 y=src.sample(lin,at).rgb;
        float3 chroma=mix(y,src.sample(lin,at-float2(size.x/410,0)).rgb,0.68);
        float3 luma=float3(.299,.587,.114);
        c=chroma+dot(y-chroma,luma)+noise(line*2111u+uint(p.x))*(.045+.17*tear);
    }
    if(s.mask==4u){
        float y=dot(c,float3(.299,.587,.114));
        float2 r=uv*2-1;
        float grain=noise(uint(p.y)*4099u+uint(p.x)+s.tick*69069u);
        c=(mix(c,float3(y),.27)*float3(1.09,.96,.81)+.046+grain*.095)
           *(1.-.19*dot(r,r)+noise(s.tick)*.06);
    }else if(s.mask==5u){
        c=float3(dot(c,float3(.299,.587,.114)));
    }else if(s.mask==6u){
        float2 shift=float2(size.x/210.,0);
        c.r=src.sample(lin,p.xy+shift).r;
        c.b=src.sample(lin,p.xy-shift).b;
    }else if(s.mask==7u){
        float offset=fract(uv.y-float(s.tick%120u)/120.+.2)-.5;
        float band=1.-smoothstep(.0,.075,abs(offset));
        float skew=band*(.036+.018*noise(uint(uv.y*540)+s.tick));
        c=src.sample(lin,p.xy+float2(size.x*skew,0)).rgb+
          band*.32*noise(uint(p.x)+uint(p.y)*2053u+s.tick);
    }
    if(s.mask==2u||s.mask==3u||s.mask==5u){
        float2 r=uv*2-1;
        c*= (1.0-.12*dot(r,r))*((uint(p.y)&1u)?1.07:.79);
        c*=1.0+.065*cos(p.x*2.094395+float3(0,2.094395,4.18879));
    }
    return float4(mix(raw.rgb,saturate(c),s.strength),raw.a);
}
