// Sidekick helper: talks to the Sidekick server over a private Unix socket using JSON lines.
//
//   helper -> server  {"event": "volume" | "mic" | "calendar" | "calendar_denied" | "apps" | "audio", "data": ...}
//   server -> helper  {"cmd": "volume.set", "level": 0...1} | {"cmd": "volume.mute", "muted": bool}
//                     {"cmd": "mic.mute", "muted": bool} | {"cmd": "apps.info", "ids": [bundle id]}
//                     {"cmd": "app.open", "id": bundle id} | {"cmd": "screen.lock"}
//                     {"cmd": "audio.start"} | {"cmd": "audio.stop"}  (spectrum while media plays)
//
// The server checks every command against its allowlist first.
// Exits when the socket closes, so it only runs while the server needs it.

import Foundation

signal(SIGPIPE, SIG_IGN)

guard CommandLine.arguments.count > 1 else {
    FileHandle.standardError.write("usage: sidekick-helper SOCKET_PATH\n".data(using: .utf8)!)
    exit(2)
}

let link = Link(socketPath: CommandLine.arguments[1])
let volume = Volume { level, muted in link.emit("volume", ["level": level, "muted": muted]) }
let mic = Mic { available, muted in link.emit("mic", ["available": available, "muted": muted]) }
let calendar = CalendarFeed(
    onEvents: { link.emit("calendar", $0) },
    onDenied: { link.emit("calendar_denied", NSNull()) }
)
var audio: AnyObject?
if #available(macOS 14.2, *) {
    audio = AudioSpectrum { bands, beat in link.emit("audio", ["bands": bands, "beat": beat]) }
}

func setAudio(_ on: Bool) {
    guard #available(macOS 14.2, *), let spectrum = audio as? AudioSpectrum else { return }
    if on { spectrum.start() } else { spectrum.stop() }
}

link.onCommand = { cmd in
    switch cmd["cmd"] as? String {
    case "volume.set":
        if let level = cmd["level"] as? Double { volume.set(level: Float32(level)) }
    case "volume.mute":
        if let muted = cmd["muted"] as? Bool { volume.set(muted: muted) }
    case "mic.mute":
        if let muted = cmd["muted"] as? Bool { mic.set(muted: muted) }
    case "apps.info":
        if let ids = cmd["ids"] as? [String] { link.emit("apps", Deck.appInfo(ids)) }
    case "app.open":
        if let id = cmd["id"] as? String { Deck.open(id) }
    case "screen.lock":
        Deck.lock()
    case "audio.start":
        setAudio(true)
    case "audio.stop":
        setAudio(false)
    default:
        break
    }
}

volume.start()
mic.start()
calendar.start()
RunLoop.main.run()
