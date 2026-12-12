// Contact sheets only; exact PNG extraction and manifests stay in the qualified core.
import AppKit
import ImageIO
import UniformTypeIdentifiers
func fail(_ message: String) -> Never { fputs(message+"\n",stderr);exit(1) }
if CommandLine.arguments.dropFirst().first == "--check" { print("TONFELD_CONTACT_SHEETS_READY");exit(0) }
guard CommandLine.arguments.count == 2 else { fail("Expected a trusted inspection plan") }
let plan=URL(fileURLWithPath:CommandLine.arguments[1]), directory=plan.deletingLastPathComponent()
guard let raw=try? Data(contentsOf:plan),let data=(try? JSONSerialization.jsonObject(with:raw)) as? [String:Any],
 let requests=data["requests"] as? [[String:Any]],(1...48).contains(requests.count),let source=data["source"] as? [String:Any],
 let name=source["name"] as? String,let hash=source["sha256"] as? String else { fail("Invalid inspection plan") }
func localName(_ value: Any?) -> String {
 guard let text=value as? String,!text.isEmpty,!text.contains("/"),!text.contains("\\"),text != ".",text != "..",text.hasSuffix(".png") else { fail("Invalid sheet/frame name") };return text
}
let attrs:[NSAttributedString.Key:Any]=[.font:NSFont.systemFont(ofSize:14),.foregroundColor:NSColor.white]
for offset in stride(from:0,to:requests.count,by:16) {
 let rows=Array(requests[offset..<min(offset+16,requests.count)]),width=1344,height=((rows.count+3)/4)*240
 guard let context=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:width*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else { fail("Cannot allocate sheet") }
 context.setFillColor(CGColor(red:24/255,green:32/255,blue:31/255,alpha:1));context.fill(CGRect(x:0,y:0,width:width,height:height));context.interpolationQuality = .high
 NSGraphicsContext.saveGraphicsState();NSGraphicsContext.current=NSGraphicsContext(cgContext:context,flipped:false)
 for (cell,row) in rows.enumerated() {
  let x=(cell%4)*336,y=(cell/4)*240,file=directory.appendingPathComponent(localName(row["file"]))
  guard let input=CGImageSourceCreateWithURL(file as CFURL,nil),let image=CGImageSourceCreateImageAtIndex(input,0,nil),image.width>0,image.height>0 else { fail("Cannot read frame") }
  let scale=min(320.0/Double(image.width),180.0/Double(image.height)),w=floor(Double(image.width)*scale),h=floor(Double(image.height)*scale)
  context.draw(image,in:CGRect(x:Double(x+8)+(320-w)/2,y:Double(height-y-8)-h-(180-h)/2,width:w,height:h))
  let title=String(name.prefix(29))+" / "+String(hash.prefix(8))
  (title as NSString).draw(at:CGPoint(x:x+8,y:height-y-208),withAttributes:attrs)
  guard let time=row["normalizedTimeSec"] as? Double,let frame=row["frameIndex"] as? Int,let request=row["requestIndex"] as? Int else { fail("Invalid frame binding") }
  let label=String(format:"%.6fs  frame %d  request %d",locale:Locale(identifier:"en_US_POSIX"),time,frame,request)
  (label as NSString).draw(at:CGPoint(x:x+8,y:height-y-230),withAttributes:attrs)
 }
 NSGraphicsContext.restoreGraphicsState()
 let output=directory.appendingPathComponent(localName(rows[0]["sheet"]))
 guard let image=context.makeImage(),let destination=CGImageDestinationCreateWithURL(output as CFURL,UTType.png.identifier as CFString,1,nil) else { fail("Cannot create sheet PNG") }
 CGImageDestinationAddImage(destination,image,nil);guard CGImageDestinationFinalize(destination) else { fail("Cannot write sheet PNG") }
}
