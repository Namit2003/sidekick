import Foundation

/// JSON-lines connection to the server's Unix socket.
final class Link {
    private let handle: FileHandle
    private let out = DispatchQueue(label: "link.out")
    private var buffer = Data()
    var onCommand: (([String: Any]) -> Void)?

    init(socketPath: String) {
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)
        let path = Array(socketPath.utf8)
        guard fd >= 0, path.count < MemoryLayout.size(ofValue: addr.sun_path) else { exit(1) }
        withUnsafeMutableBytes(of: &addr.sun_path) { $0.copyBytes(from: path) }
        let ok = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) == 0
            }
        }
        guard ok else { exit(1) }

        handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        handle.readabilityHandler = { [weak self] h in
            let data = h.availableData
            if data.isEmpty { exit(0) }  // server went away
            DispatchQueue.main.async { self?.receive(data) }
        }
    }

    func emit(_ event: String, _ data: Any) {
        guard var json = try? JSONSerialization.data(withJSONObject: ["event": event, "data": data])
        else { return }
        json.append(0x0A)
        out.async { [handle] in
            do { try handle.write(contentsOf: json) } catch { exit(0) }
        }
    }

    private func receive(_ data: Data) {
        buffer.append(data)
        while let nl = buffer.firstIndex(of: 0x0A) {
            let line = buffer[buffer.startIndex..<nl]
            buffer.removeSubrange(buffer.startIndex...nl)
            if let obj = try? JSONSerialization.jsonObject(with: line) as? [String: Any] {
                onCommand?(obj)
            }
        }
    }
}
