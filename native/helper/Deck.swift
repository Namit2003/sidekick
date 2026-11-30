import AppKit

/// Deck actions: app names/icons, opening apps, locking the screen.
enum Deck {
    static let iconSize = 96

    /// Name and PNG icon (base64) for each installed app. Unknown bundle IDs are skipped.
    static func appInfo(_ ids: [String]) -> [[String: String]] {
        ids.compactMap { id in
            guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) else { return nil }
            let name = FileManager.default.displayName(atPath: url.path)
                .replacingOccurrences(of: ".app", with: "")
            return ["id": id, "name": name, "icon": png(NSWorkspace.shared.icon(forFile: url.path))]
        }
    }

    static func open(_ id: String) {
        guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) else { return }
        NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
    }

    /// Same as Control-Command-Q. Falls back to sleeping the display.
    static func lock() {
        typealias LockFn = @convention(c) () -> Int32
        if let lib = dlopen("/System/Library/PrivateFrameworks/login.framework/Versions/Current/login", RTLD_LAZY),
            let sym = dlsym(lib, "SACLockScreenImmediate")
        {
            _ = unsafeBitCast(sym, to: LockFn.self)()
            return
        }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/pmset")
        p.arguments = ["displaysleepnow"]
        try? p.run()
    }

    private static func png(_ image: NSImage) -> String {
        let rep = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: iconSize, pixelsHigh: iconSize, bitsPerSample: 8,
            samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
            bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        image.draw(in: NSRect(x: 0, y: 0, width: iconSize, height: iconSize))
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using: .png, properties: [:])?.base64EncodedString() ?? ""
    }
}
