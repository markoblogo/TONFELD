import AppKit
let ws = NSWorkspace.shared
var pid = ws.frontmostApplication?.processIdentifier
var n=0, changes=0, agent=0
print("ready"); fflush(stdout)
while !FileManager.default.fileExists(atPath:CommandLine.arguments[1]) && n<1600 {
 let a=ws.frontmostApplication
 if let id=a?.processIdentifier {
 if pid != id {changes+=1; pid=id}
 if a?.bundleIdentifier?.hasPrefix("local.tonfeld.r6d")==true {agent+=1}
 n+=1
 }
 RunLoop.current.run(until: Date().addingTimeInterval(0.04))
}
print(n,changes,agent)
