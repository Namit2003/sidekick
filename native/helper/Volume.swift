import AudioToolbox  // kAudioHardwareServiceDeviceProperty_VirtualMainVolume
import CoreAudio
import Foundation

/// System output volume and mute for the default output device, with change notifications.
final class Volume {
    private let onChange: (Double, Bool) -> Void
    private var device = AudioDeviceID(kAudioObjectUnknown)
    private var last: (Double, Bool)?
    private let queue = DispatchQueue.main
    private lazy var deviceListener: AudioObjectPropertyListenerBlock = { [weak self] _, _ in
        self?.report()
    }

    init(onChange: @escaping (Double, Bool) -> Void) {
        self.onChange = onChange
    }

    func start() {
        var defaultOut = Self.address(kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal)
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &defaultOut, queue) {
            [weak self] _, _ in self?.attach()
        }
        attach()
    }

    func set(level: Float32) {
        var value = min(max(level, 0), 1)
        var addr = Self.address(kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioDevicePropertyScopeOutput)
        AudioObjectSetPropertyData(device, &addr, 0, nil, UInt32(MemoryLayout<Float32>.size), &value)
        if value > 0 { set(muted: false) }
    }

    func set(muted: Bool) {
        var value: UInt32 = muted ? 1 : 0
        var addr = Self.address(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
        AudioObjectSetPropertyData(device, &addr, 0, nil, UInt32(MemoryLayout<UInt32>.size), &value)
    }

    // Follow the default output device (e.g. when headphones connect).
    private func attach() {
        if device != kAudioObjectUnknown { listen(false) }
        var id = AudioDeviceID(kAudioObjectUnknown)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var addr = Self.address(kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal)
        AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &id)
        device = id
        listen(true)
        report()
    }

    private func listen(_ on: Bool) {
        let props: [(AudioObjectPropertySelector, AudioObjectPropertyElement)] = [
            (kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioObjectPropertyElementMain),
            (kAudioDevicePropertyMute, kAudioObjectPropertyElementMain),
        ]
        for (sel, el) in props {
            var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioDevicePropertyScopeOutput, mElement: el)
            guard AudioObjectHasProperty(device, &addr) else { continue }
            if on {
                AudioObjectAddPropertyListenerBlock(device, &addr, queue, deviceListener)
            } else {
                AudioObjectRemovePropertyListenerBlock(device, &addr, queue, deviceListener)
            }
        }
    }

    private func report() {
        var level: Float32 = 0
        var size = UInt32(MemoryLayout<Float32>.size)
        var vol = Self.address(kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioDevicePropertyScopeOutput)
        AudioObjectGetPropertyData(device, &vol, 0, nil, &size, &level)

        var muted: UInt32 = 0
        size = UInt32(MemoryLayout<UInt32>.size)
        var mute = Self.address(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
        if AudioObjectHasProperty(device, &mute) {
            AudioObjectGetPropertyData(device, &mute, 0, nil, &size, &muted)
        }
        let state = ((Double(level) * 100).rounded() / 100, muted != 0)
        if let last, last == state { return }  // only report real changes
        last = state
        onChange(state.0, state.1)
    }

    private static func address(_ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope)
        -> AudioObjectPropertyAddress
    {
        AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    }
}
