// Synthetic, local fixtures. No user files.
import Foundation
import ImageIO
import CoreGraphics
let folder=URL(fileURLWithPath:CommandLine.arguments[1])
func make(_ type:String,_ name:String,_ width:Int,_ height:Int,orientation:Int=1,p3:Bool=false) {
    let color=CGColorSpace(name:p3 ? CGColorSpace.displayP3:CGColorSpace.sRGB)!
    let ctx=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:0,space:color,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    let rect=CGRect(x:0,y:0,width:width,height:height)
    ctx.clear(rect)
    ctx.setFillColor(red:1,green:0,blue:0,alpha:1)
    ctx.fill(CGRect(x:0,y:0,width:width/2,height:height))
    if type != "public.png" {
        ctx.setFillColor(red:0,green:0,blue:1,alpha:1)
        ctx.fill(CGRect(x:width/2,y:0,width:width/2,height:height))
    }
    let file=folder.appendingPathComponent(name) as CFURL
    let dest=CGImageDestinationCreateWithURL(file,type as CFString,1,nil)!
    CGImageDestinationAddImage(dest,ctx.makeImage()!,[kCGImagePropertyOrientation:orientation] as CFDictionary)
    precondition(CGImageDestinationFinalize(dest))
}
make("public.jpeg","turned.jpg",320,240,orientation:6)
make("public.heic","wide.heic",320,240,p3:true)
make("public.tiff","test.tiff",320,240)
make("public.png","alpha.png",320,240)
make("public.jpeg","large.jpg",4000,3000)
