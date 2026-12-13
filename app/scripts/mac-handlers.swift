import AppKit
import UniformTypeIdentifiers

// Read-only. Compare paths because private previews are separate candidates.
let workspace = NSWorkspace.shared
let target = URL(fileURLWithPath: CommandLine.arguments[1]).resolvingSymlinksInPath()
let rows = try CommandLine.arguments.dropFirst(2).map { path -> [String:Any] in
    let file = URL(fileURLWithPath: path)
    let content = try file.resourceValues(forKeys: [.contentTypeKey]).contentType
    let candidates = workspace.urlsForApplications(toOpen: file)
    let current = workspace.urlForApplication(toOpen: file)
    return ["ext":file.pathExtension.lowercased(), "uti":content?.identifier ?? "UNKNOWN",
            "offered":candidates.contains { $0.resolvingSymlinksInPath().path == target.path },
            "default":current?.resolvingSymlinksInPath().path == target.path,
            "defaultKnown":current != nil]
}
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: rows))
