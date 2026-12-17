import Foundation
import CoreGraphics

// Mouse state only. No event tap, keyboard access, storage or screenshots.
guard CommandLine.arguments.count == 3, let id=UInt32(CommandLine.arguments[2]) else { exit(2) }
let display=CommandLine.arguments[1]=="screen"
func bounds() -> CGRect? {
    if display { return CGDisplayIsActive(id) != 0 ? CGDisplayBounds(id) : nil }
    guard let rows=CGWindowListCopyWindowInfo([.optionIncludingWindow],id) as? [[String:Any]],
          let row=rows.first, let box=row[kCGWindowBounds as String] as? NSDictionary
    else {return nil}
    return CGRect(dictionaryRepresentation:box)
}
let parent=getppid()
var box:CGRect?, tick=0
var pressed=false, visible=false
while parent==getppid() && parent>1 {
    autoreleasepool {
        if tick%6==0 {box=bounds()}
        tick+=1
        let down=CGEventSource.buttonState(.combinedSessionState,button:.left) ||
            CGEventSource.buttonState(.combinedSessionState,button:.right)
        defer {pressed=down}
        guard let r=box, let p=CGEvent(source:nil)?.location, r.contains(p) else {
            if visible {print("null");fflush(stdout);visible=false}
            return
        }
        visible=true
        print("[\((p.x-r.minX)/r.width),\((p.y-r.minY)/r.height),\(down && !pressed ? 1:0)]")
        fflush(stdout)
    }
    usleep(16667)
}
