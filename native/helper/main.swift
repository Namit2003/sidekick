// Sidekick helper: talks to the Sidekick server over a private Unix socket using JSON lines.
//
//   helper -> server  {"event": "volume" | "calendar" | "calendar_denied", "data": ...}
//   server -> helper  {"cmd": "volume.set", "level": 0.0...1.0} | {"cmd": "volume.mute", "muted": bool}
//
// Exits when the socket closes, so it only runs while the server needs it.

import Foundation

signal(SIGPIPE, SIG_IGN)

guard CommandLine.arguments.count > 1 else {
    FileHandle.standardError.write("usage: sidekick-helper SOCKET_PATH\n".data(using: .utf8)!)
    exit(2)
}

let link = Link(socketPath: CommandLine.arguments[1])
let volume = Volume { level, muted in link.emit("volume", ["level": level, "muted": muted]) }
let calendar = CalendarFeed(
    onEvents: { link.emit("calendar", $0) },
    onDenied: { link.emit("calendar_denied", NSNull()) }
)

link.onCommand = { cmd in
    switch cmd["cmd"] as? String {
    case "volume.set":
        if let level = cmd["level"] as? Double { volume.set(level: Float32(level)) }
    case "volume.mute":
        if let muted = cmd["muted"] as? Bool { volume.set(muted: muted) }
    default:
        break
    }
}

volume.start()
calendar.start()
RunLoop.main.run()
