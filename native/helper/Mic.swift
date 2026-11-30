import CoreAudio
import Foundation

/// Mute for the default input. If that is an aggregate device without its own mute,
/// the mics inside it are muted instead.
final class Mic {
    private let onChange: (Bool, Bool) -> Void  // (available, muted)
    private var input = AudioDeviceID(kAudioObjectUnknown)
    private var targets: [AudioDeviceID] = []
    private var last: (Bool, Bool)?
    private let queue = DispatchQueue.main
    private lazy var listener: AudioObjectPropertyListenerBlock = { [weak self] _, _ in self?.report() }
    private lazy var reattach: AudioObjectPropertyListenerBlock = { [weak self] _, _ in self?.attach() }

    init(onChange: @escaping (Bool, Bool) -> Void) {
        self.onChange = onChange
    }

    func start() {
        var addr = Self.address(kAudioHardwarePropertyDefaultInputDevice, kAudioObjectPropertyScopeGlobal)
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, queue, reattach)
        attach()
    }

    func set(muted: Bool) {
        var value: UInt32 = muted ? 1 : 0
        for id in targets {
            var addr = Self.muteAddress
            AudioObjectSetPropertyData(id, &addr, 0, nil, UInt32(MemoryLayout<UInt32>.size), &value)
        }
    }

    private func attach() {
        for id in targets { listen(id, false) }
        if input != kAudioObjectUnknown { listenSubDevices(false) }

        var id = AudioDeviceID(kAudioObjectUnknown)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var addr = Self.address(kAudioHardwarePropertyDefaultInputDevice, kAudioObjectPropertyScopeGlobal)
        AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &id)
        input = id
        targets = Self.canMute(id) ? [id] : Self.subDevices(of: id).filter(Self.canMute)
        for id in targets { listen(id, true) }
        listenSubDevices(true)  // an aggregate's members can change
        report()
    }

    private func listen(_ id: AudioDeviceID, _ on: Bool) {
        var addr = Self.muteAddress
        if on {
            AudioObjectAddPropertyListenerBlock(id, &addr, queue, listener)
        } else {
            AudioObjectRemovePropertyListenerBlock(id, &addr, queue, listener)
        }
    }

    private func listenSubDevices(_ on: Bool) {
        var addr = Self.address(kAudioAggregateDevicePropertyActiveSubDeviceList, kAudioObjectPropertyScopeGlobal)
        guard AudioObjectHasProperty(input, &addr) else { return }
        if on {
            AudioObjectAddPropertyListenerBlock(input, &addr, queue, reattach)
        } else {
            AudioObjectRemovePropertyListenerBlock(input, &addr, queue, reattach)
        }
    }

    private func report() {
        let muted = !targets.isEmpty && targets.allSatisfy { id in
            var value: UInt32 = 0
            var size = UInt32(MemoryLayout<UInt32>.size)
            var addr = Self.muteAddress
            AudioObjectGetPropertyData(id, &addr, 0, nil, &size, &value)
            return value != 0
        }
        let state = (!targets.isEmpty, muted)
        if let last, last == state { return }
        last = state
        onChange(state.0, state.1)
    }

    private static let muteAddress = address(kAudioDevicePropertyMute, kAudioDevicePropertyScopeInput)

    private static func canMute(_ id: AudioDeviceID) -> Bool {
        var addr = muteAddress
        var settable: DarwinBoolean = false
        return AudioObjectHasProperty(id, &addr)
            && AudioObjectIsPropertySettable(id, &addr, &settable) == noErr && settable.boolValue
    }

    private static func subDevices(of id: AudioDeviceID) -> [AudioDeviceID] {
        var addr = address(kAudioAggregateDevicePropertyActiveSubDeviceList, kAudioObjectPropertyScopeGlobal)
        var size: UInt32 = 0
        guard AudioObjectHasProperty(id, &addr),
            AudioObjectGetPropertyDataSize(id, &addr, 0, nil, &size) == noErr, size > 0
        else { return [] }
        var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
        AudioObjectGetPropertyData(id, &addr, 0, nil, &size, &ids)
        return ids
    }

    private static func address(_ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope)
        -> AudioObjectPropertyAddress
    {
        AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    }
}
