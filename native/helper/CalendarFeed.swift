import AppKit
import EventKit

/// Upcoming events (next 48 hours) from every calendar in Calendar.app.
/// Sends only title, times, calendar name and color. No notes, locations or attendees.
final class CalendarFeed {
    private let store = EKEventStore()
    private let onEvents: ([[String: Any]]) -> Void
    private let onDenied: () -> Void
    private var timer: Timer?

    init(onEvents: @escaping ([[String: Any]]) -> Void, onDenied: @escaping () -> Void) {
        self.onEvents = onEvents
        self.onDenied = onDenied
    }

    func start() {
        store.requestFullAccessToEvents { [weak self] granted, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                guard granted else { return self.onDenied() }
                NotificationCenter.default.addObserver(
                    forName: .EKEventStoreChanged, object: self.store, queue: .main
                ) { [weak self] _ in self?.send() }
                // Re-send every 5 minutes so the 48-hour window moves and past events drop off.
                self.timer = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { [weak self] _ in
                    self?.send()
                }
                self.send()
            }
        }
    }

    private func send() {
        let now = Date()
        let predicate = store.predicateForEvents(
            withStart: now, end: now.addingTimeInterval(48 * 3600), calendars: nil)
        let events = store.events(matching: predicate)
            .filter { event in
                event.attendees?.first(where: { $0.isCurrentUser })?.participantStatus != .declined
            }
            .sorted { $0.startDate < $1.startDate }
            .prefix(20)
            .map { event -> [String: Any] in
                [
                    "title": event.title ?? "",
                    "start": event.startDate.timeIntervalSince1970,
                    "end": event.endDate.timeIntervalSince1970,
                    "all_day": event.isAllDay,
                    "calendar": event.calendar.title,
                    "color": Self.hex(event.calendar.color),
                ]
            }
        onEvents(Array(events))
    }

    private static func hex(_ color: NSColor?) -> String {
        guard let c = color?.usingColorSpace(.sRGB) else { return "#888888" }
        return String(
            format: "#%02X%02X%02X",
            Int(c.redComponent * 255), Int(c.greenComponent * 255), Int(c.blueComponent * 255))
    }
}
