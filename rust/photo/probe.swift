// macOS-only capability test. Everything stays in memory.
import Foundation
import CoreImage
import ImageIO

let types = ["public.png","public.jpeg","public.heic","public.tiff","org.webmproject.webp","com.compuserve.gif"]
let inputs = CGImageSourceCopyTypeIdentifiers() as! [String]
let outputs = CGImageDestinationCopyTypeIdentifiers() as! [String]
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let bitmap = CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
func surface(_ width:Int, _ height:Int) -> CGContext {
    CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:width*4,space:space,bitmapInfo:bitmap)!
}
let ctx = surface(160,96)
ctx.clear(CGRect(x:0,y:0,width:160,height:96))
ctx.setFillColor(red:1,green:0,blue:0,alpha:1)
ctx.fill(CGRect(x:0,y:0,width:80,height:96))
let source = ctx.makeImage()!
let software = CommandLine.arguments.contains("--software")
let ci = CIContext(options:[.useSoftwareRenderer:software])
let filtered = CIImage(cgImage:source).applyingFilter("CIExposureAdjust",parameters:["inputEV":-1.0])
let rendered = ci.createCGImage(filtered,from:filtered.extent,format:.RGBA8,colorSpace:space)
print("Core Image",software ? "software" : "default",rendered != nil)
let frame = rendered ?? source
var failed = rendered == nil
for type in types {
    print(type,"read",inputs.contains(type),"write",outputs.contains(type))
    if !outputs.contains(type) || !inputs.contains(type) { continue }
    let bytes = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(bytes,type as CFString,1,nil) else { print("destination failed",type); failed=true; continue }
    CGImageDestinationAddImage(dest,frame,[kCGImagePropertyOrientation:6] as CFDictionary)
    guard CGImageDestinationFinalize(dest),
          let src = CGImageSourceCreateWithData(bytes,nil) else {print("roundtrip failed",type); failed=true; continue}
    let options = [kCGImageSourceCreateThumbnailFromImageAlways:true,
                   kCGImageSourceCreateThumbnailWithTransform:true,
                   kCGImageSourceThumbnailMaxPixelSize:80] as CFDictionary
    guard let thumb = CGImageSourceCreateThumbnailAtIndex(src,0,options) else {print("roundtrip failed",type); failed=true; continue}
    let meta = CGImageSourceCopyPropertiesAtIndex(src,0,nil)! as NSDictionary
    let orientation = meta[kCGImagePropertyOrientation] as? Int ?? 1
    let rotated = orientation >= 5
    let rawW = meta[kCGImagePropertyPixelWidth] as! Int
    let rawH = meta[kCGImagePropertyPixelHeight] as! Int
    let displayW = rotated ? rawH : rawW
    let displayH = rotated ? rawW : rawH
    print("stored",type,rawW,rawH)
    if thumb.width * displayH != thumb.height * displayW || thumb.width != 48 || thumb.height != 80 { print("WARN geometry",type,thumb.width,thumb.height,orientation); failed=true }
    if type == "public.jpeg" { if orientation != 6 { failed=true } }
    let pixels = surface(thumb.width,thumb.height)
    pixels.draw(thumb,in:CGRect(x:0,y:0,width:thumb.width,height:thumb.height))
    let p = pixels.data!.assumingMemoryBound(to:UInt8.self)
    let first = 4*(thumb.width*4+4), last = 4*(thumb.width*(thumb.height-5)+thumb.width-5)
    let alpha = [p[first+3],p[last+3]].sorted()
    if type == "public.png" {
        if alpha != [0,255] { print("FAIL alpha"); failed=true }
        if rendered != nil && !(130...220).contains(Int(max(p[first],p[last]))) {print("FAIL exposure");failed=true}
    }
    print("roundtrip",type,thumb.width,thumb.height,"orientation",orientation,"alpha",alpha)
}

if failed { exit(1) }
