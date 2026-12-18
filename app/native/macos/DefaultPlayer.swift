import AppKit
import UniformTypeIdentifiers

// Only change the requested type, never a URL scheme or a generic parent type.
let args = CommandLine.arguments
guard args.count == 4, ["check", "set"].contains(args[1]),
      let bundle = Bundle(path: args[2]),
      let docs = bundle.infoDictionary?["CFBundleDocumentTypes"] as? [[String:Any]],
      let media = docs.first(where: { $0["CFBundleTypeName"] as? String == "TONFELD media" }),
      let extensions = media["CFBundleTypeExtensions"] as? [String],
      extensions.contains(args[3]), let type = UTType(filenameExtension: args[3]),
      !type.isDynamic, ![UTType.data, .item, .content, .audio, .movie, .image, .audiovisualContent].contains(type)
else { exit(2) }
let workspace = NSWorkspace.shared
func current() -> String {
    workspace.urlForApplication(toOpen: type)?.resolvingSymlinksInPath().path ?? ""
}
if args[1] == "check" {
    print(current())
} else {
    let target = bundle.bundleURL.resolvingSymlinksInPath()
    guard target.path == "/Applications/TONFELD.app" else { exit(3) }
    workspace.setDefaultApplication(at: target, toOpen: type) { error in
        exit(error == nil && current() == target.path ? 0 : 1)
    }
    RunLoop.main.run()
}
