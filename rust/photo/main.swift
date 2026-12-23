import Foundation
import CoreImage
import ImageIO
import Vision

@_silgen_name("photo_geometry")
func geometry(_ input: UnsafePointer<UInt32>, _ output: UnsafeMutablePointer<UInt32>) -> Int32

struct Edit: Decodable {
    let x,y,w,h,turns,width,height: UInt32
    let exposure,brightness,contrast,saturation,warmth: Double
    let filter: String
    let cutout: Bool?
}
func fail(_ s: String) -> Never {
    FileHandle.standardError.write(Data(s.utf8))
    exit(1)
}
let args = CommandLine.arguments
guard args.count == 5 else { fail("Invalid job") }
let mode = args[1]
let preview = mode == "preview"
let jpeg = mode == "jpeg"
let noCache = [kCGImageSourceShouldCache:false] as CFDictionary
guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath:args[2]) as CFURL,noCache),
      CGImageSourceGetCount(src)==1, let uti=CGImageSourceGetType(src) as String?,
      ["public.png","public.jpeg","public.heic","public.heif","public.tiff","org.webmproject.webp"].contains(uti),
      let meta=CGImageSourceCopyPropertiesAtIndex(src,0,noCache) as? [CFString:Any],
      let rawW=meta[kCGImagePropertyPixelWidth] as? Int, let rawH=meta[kCGImagePropertyPixelHeight] as? Int
else { fail("Choose a single PNG, JPEG, HEIC, TIFF or WebP image") }
let orientation = meta[kCGImagePropertyOrientation] as? Int ?? 1
guard (1...8).contains(orientation), (1...65535).contains(rawW), (1...65535).contains(rawH),
      rawW*rawH <= 40000000 else { fail("Invalid dimensions or over 40 MP") }
if (meta[kCGImagePropertyDepth] as? Int ?? 8) > 8 || CGImageSourceCopyAuxiliaryDataInfoAtIndex(src,0,kCGImageAuxiliaryDataTypeHDRGainMap) != nil {
    fail("Use an SDR 8-bit copy for this version")
}
let sw=orientation>=5 ? rawH:rawW, sh=orientation>=5 ? rawW:rawH
if mode == "inspect" {
    print("{\"w\":\(sw),\"h\":\(sh)}")
    exit(0)
}
guard preview || jpeg || mode=="png",
      let e=try? JSONDecoder().decode(Edit.self,from:Data(args[4].utf8)),
      (-5...5).contains(e.exposure), (-1...1).contains(e.brightness),
      (0...2).contains(e.contrast), (0...2).contains(e.saturation), (-1...1).contains(e.warmth)
else {fail("Invalid adjustments")}
var g=[UInt32](repeating:0,count:6)
guard geometry([UInt32(sw),UInt32(sh),e.x,e.y,e.w,e.h,e.turns,e.width,e.height,preview ? 1:0],&g)==0 else {fail("Invalid crop or output dimensions")}
let W=Int(g[4]), H=Int(g[5]), space=CGColorSpace(name:CGColorSpace.sRGB)!
let bounds=CGRect(x:0,y:0,width:W,height:H)
let decodeScale=min(1.0, max(Double(W)/Double(e.turns%2==0 ? e.w:e.h),Double(H)/Double(e.turns%2==0 ? e.h:e.w))*2)
let maxSide=preview ? max(1,Int(ceil(Double(max(sw,sh))*decodeScale))) : max(sw,sh)
let opts=[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:maxSide] as CFDictionary
guard var decoded=CGImageSourceCreateThumbnailAtIndex(src,0,opts) else {fail("Cannot decode image")}
if e.cutout == true {
    let handler = VNImageRequestHandler(cgImage:decoded,options:[:])
    let request = VNGenerateForegroundInstanceMaskRequest()
    do {
        try handler.perform([request])
        guard let subject=request.results?.first,!subject.allInstances.isEmpty else {fail("No foreground detected")}
        let pixels=try subject.generateMaskedImage(ofInstances:subject.allInstances,from:handler,croppedToInstancesExtent:false)
        let foreground=CIImage(cvPixelBuffer:pixels)
        guard let output=CIContext().createCGImage(foreground,from:foreground.extent),
              output.width==decoded.width,output.height==decoded.height else {fail("Invalid foreground dimensions")}
        decoded=output
    } catch {fail("Foreground unavailable. Use the manual mask brush.")}
}
let sx=CGFloat(decoded.width)/CGFloat(sw),sy=CGFloat(decoded.height)/CGFloat(sh)
let crop=CGRect(x:CGFloat(e.x)*sx,y:CGFloat(sh-Int(e.y)-Int(e.h))*sy,width:CGFloat(e.w)*sx,height:CGFloat(e.h)*sy)
var image=CIImage(cgImage:decoded).cropped(to:crop).transformed(by:CGAffineTransform(translationX:-crop.minX,y:-crop.minY))
image=image.oriented(forExifOrientation:[1,6,3,8][Int(e.turns)])
let area=image.extent
let dx=CGFloat(W)/CGFloat(e.width),dy=CGFloat(H)/CGFloat(e.height)
let dest=CGRect(x:CGFloat(g[0])*dx,y:CGFloat(e.height-g[1]-g[3])*dy,width:CGFloat(g[2])*dx,height:CGFloat(g[3])*dy)
image=image.transformed(by:CGAffineTransform(translationX:-area.minX,y:-area.minY))
let ax=dest.width/area.width, ay=dest.height/area.height
image=image.clampedToExtent().applyingFilter("CILanczosScaleTransform",parameters:["inputScale":ay,"inputAspectRatio":ax/ay])
    .transformed(by:CGAffineTransform(translationX:dest.minX,y:dest.minY)).cropped(to:dest)
if e.exposure != 0 { image=image.applyingFilter("CIExposureAdjust",parameters:["inputEV":e.exposure]) }
if e.warmth != 0 {
    image=image.applyingFilter("CITemperatureAndTint",parameters:["inputNeutral":CIVector(x:6500+CGFloat(e.warmth)*2300,y:0),"inputTargetNeutral":CIVector(x:6500,y:0)])
}
if e.brightness != 0 || e.contrast != 1 || e.saturation != 1 {
    image=image.applyingFilter("CIColorControls",parameters:["inputBrightness":e.brightness,"inputContrast":e.contrast,"inputSaturation":e.saturation])
}
let filters=["Mono":"CIPhotoEffectMono","Noir":"CIPhotoEffectNoir","Chrome":"CIPhotoEffectChrome","Fade":"CIPhotoEffectFade","Instant":"CIPhotoEffectInstant","Sepia":"CISepiaTone"]
if e.filter != "Original" {
    guard let name=filters[e.filter] else {fail("Unknown filter")}
    image=image.applyingFilter(name)
}
let bg=CIImage(color:jpeg ? .white : .clear).cropped(to:bounds)
image=image.cropped(to:dest).composited(over:bg)
func render(_ cpu:Bool)->CGImage? {
    let ctx=CIContext(options:[.useSoftwareRenderer:cpu,.cacheIntermediates:false])
    return ctx.createCGImage(image,from:bounds,format:.RGBA8,colorSpace:space)
}
guard let result=render(false) ?? render(true) else {fail("Image render failed")}
let url=URL(fileURLWithPath:args[3]) as CFURL
let type=jpeg ? "public.jpeg":"public.png"
guard let target=CGImageDestinationCreateWithURL(url,type as CFString,1,nil) else {fail("Cannot create output")}
CGImageDestinationAddImage(target,result,[kCGImageDestinationLossyCompressionQuality:0.94] as CFDictionary)
guard CGImageDestinationFinalize(target),let saved=CGImageSourceCreateWithURL(url,noCache),
    let check=CGImageSourceCreateImageAtIndex(saved,0,[kCGImageSourceShouldCacheImmediately:true] as CFDictionary),
    check.width==W,check.height==H else {fail("Cannot verify output")}
