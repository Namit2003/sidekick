import Accelerate
import CoreAudio
import Foundation

/// Spectrum of what the Mac is playing, for the phone's progress-bar visualizers.
///
/// Uses a private Core Audio process tap (macOS 14.2+) and only runs between start() and
/// stop(), which the server ties to "media is playing". The audio itself never leaves this
/// process: each frame is just 64 band levels (0...100, log spaced, low to high) plus a
/// running beat count, about 30 times a second.
@available(macOS 14.2, *)
final class AudioSpectrum {
    static let bandCount = 64
    private static let log2n: vDSP_Length = 12
    private static let size = 1 << 12           // 4096-point FFT: ~12 Hz bins at 48 kHz
    private static let framesPerSecond = 30.0
    private static let lowHz = 40.0, highHz = 16_000.0
    private static let rangeDb: Float = 48      // loudest band ≈ 1, quietest shown ≈ 48 dB below
    private static let silenceDb: Float = -80

    private let onFrame: ([Int], Int) -> Void
    private let queue = DispatchQueue(label: "sidekick.audio", qos: .userInteractive)
    private var tap = AudioObjectID(kAudioObjectUnknown)
    private var device = AudioObjectID(kAudioObjectUnknown)
    private var proc: AudioDeviceIOProcID?

    // Analysis state, touched only on `queue`.
    private let fft = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2))!
    private let window = vDSP.window(ofType: Float.self, usingSequence: .hanningDenormalized, count: size, isHalfWindow: false)
    private var ring = [Float](repeating: 0, count: size)
    private var head = 0
    private var pending = 0
    private var hop = 1600
    private var bins: [(Int, Int)] = []         // FFT bin range per band
    private var tilt: [Float] = []              // dB lift per band (music falls off with frequency)
    private var bassBins = 1..<2
    private var reference: Float = -30          // auto gain: recent loudest band, in dB
    private var bassHistory: [Float] = []
    private var lastBass: Float = 0
    private var sinceBeat = 0
    private var beats = 0

    init(onFrame: @escaping ([Int], Int) -> Void) {
        self.onFrame = onFrame
    }

    deinit { vDSP_destroy_fftsetup(fft) }

    func start() {
        guard tap == kAudioObjectUnknown else { return }
        let description = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
        description.name = "Sidekick visualizer"
        description.isPrivate = true
        description.muteBehavior = .unmuted
        guard AudioHardwareCreateProcessTap(description, &tap) == noErr else {
            tap = AudioObjectID(kAudioObjectUnknown)
            return
        }

        var format = AudioStreamBasicDescription()
        var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioTapPropertyFormat, mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain)
        AudioObjectGetPropertyData(tap, &addr, 0, nil, &size, &format)
        let rate = format.mSampleRate > 0 ? format.mSampleRate : 48_000
        queue.sync { configure(sampleRate: rate) }

        // A private aggregate device with only the tap in it: no microphones or other inputs.
        let aggregate: [String: Any] = [
            kAudioAggregateDeviceNameKey: "Sidekick visualizer",
            kAudioAggregateDeviceUIDKey: UUID().uuidString,
            kAudioAggregateDeviceIsPrivateKey: true,
            kAudioAggregateDeviceIsStackedKey: false,
            kAudioAggregateDeviceTapAutoStartKey: true,
            kAudioAggregateDeviceTapListKey: [
                [kAudioSubTapUIDKey: description.uuid.uuidString, kAudioSubTapDriftCompensationKey: true],
            ],
        ]
        guard AudioHardwareCreateAggregateDevice(aggregate as CFDictionary, &device) == noErr,
              AudioDeviceCreateIOProcIDWithBlock(&proc, device, queue, { [weak self] _, input, _, _, _ in
                  self?.consume(input)
              }) == noErr,
              AudioDeviceStart(device, proc) == noErr
        else {
            stop()
            return
        }
    }

    func stop() {
        if device != kAudioObjectUnknown {
            if let proc {
                AudioDeviceStop(device, proc)
                AudioDeviceDestroyIOProcID(device, proc)
            }
            AudioHardwareDestroyAggregateDevice(device)
        }
        if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
        proc = nil
        device = AudioObjectID(kAudioObjectUnknown)
        tap = AudioObjectID(kAudioObjectUnknown)
    }

    private func configure(sampleRate: Double) {
        let n = Self.size
        let binHz = sampleRate / Double(n)
        hop = Int(sampleRate / Self.framesPerSecond)
        let ratio = Self.highHz / Self.lowHz
        let edge = { (k: Int) in Self.lowHz * pow(ratio, Double(k) / Double(Self.bandCount)) }
        bins = (0..<Self.bandCount).map { k in
            let lo = max(1, Int((edge(k) / binHz).rounded(.up)))
            let hi = min(n / 2 - 1, Int((edge(k + 1) / binHz).rounded(.down)))
            if hi >= lo { return (lo, hi) }
            let center = max(1, min(n / 2 - 1, Int((sqrt(edge(k) * edge(k + 1)) / binHz).rounded())))
            return (center, center)
        }
        tilt = (0..<Self.bandCount).map { k in Float(3 * log2(sqrt(edge(k) * edge(k + 1)) / 1000)) }
        bassBins = max(1, Int(50 / binHz))..<max(2, Int(150 / binHz) + 1)
        ring = [Float](repeating: 0, count: n)
        head = 0
        pending = 0
        bassHistory = []
        reference = -30
    }

    /// Mix every channel down to mono into the ring, and analyse every `hop` samples.
    private func consume(_ input: UnsafePointer<AudioBufferList>) {
        let buffers = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
        guard let first = buffers.first, first.mNumberChannels > 0 else { return }
        let frames = Int(first.mDataByteSize) / (MemoryLayout<Float>.size * Int(first.mNumberChannels))
        let channels = buffers.reduce(0) { $0 + Int($1.mNumberChannels) }
        guard frames > 0, channels > 0 else { return }
        let scale = 1 / Float(channels)
        for i in 0..<frames {
            var sum: Float = 0
            for buffer in buffers {
                guard let data = buffer.mData?.assumingMemoryBound(to: Float.self) else { continue }
                let stride = Int(buffer.mNumberChannels)
                let count = Int(buffer.mDataByteSize) / MemoryLayout<Float>.size
                for c in 0..<stride where i * stride + c < count { sum += data[i * stride + c] }
            }
            ring[head] = sum * scale
            head = (head + 1) % Self.size
        }
        pending += frames
        if pending >= hop {
            pending -= hop
            analyse()
        }
    }

    private func analyse() {
        let n = Self.size
        var samples = [Float](repeating: 0, count: n)
        for i in 0..<n { samples[i] = ring[(head + i) % n] }
        vDSP.multiply(samples, window, result: &samples)

        var real = [Float](repeating: 0, count: n / 2)
        var imag = [Float](repeating: 0, count: n / 2)
        var power = [Float](repeating: 0, count: n / 2)
        real.withUnsafeMutableBufferPointer { re in
            imag.withUnsafeMutableBufferPointer { im in
                var split = DSPSplitComplex(realp: re.baseAddress!, imagp: im.baseAddress!)
                samples.withUnsafeBytes {
                    vDSP_ctoz($0.bindMemory(to: DSPComplex.self).baseAddress!, 2, &split, 1, vDSP_Length(n / 2))
                }
                vDSP_fft_zrip(fft, &split, 1, Self.log2n, FFTDirection(FFT_FORWARD))
                vDSP_zvmags(&split, 1, &power, 1, vDSP_Length(n / 2))
            }
        }
        // A full-scale sine reads 0 dB.
        let fullScale = 10 * log10(Float(n / 2) * Float(n / 2))
        let db = bins.enumerated().map { k, range -> Float in
            var sum: Float = 0
            for b in range.0...range.1 { sum += power[b] }
            let mean = sum / Float(range.1 - range.0 + 1)
            return 10 * log10(max(mean, 1e-12)) - fullScale + tilt[k]
        }

        // Auto gain: follow the loudest band up at once, and back down slowly (~4.5 dB/s).
        let loudest = db.max() ?? Self.silenceDb
        let silent = loudest < Self.silenceDb
        reference = max(loudest, reference - 0.15, -50)
        let floor = reference - Self.rangeDb
        let bands = silent ? [Int](repeating: 0, count: Self.bandCount) : db.map { value in
            Int((min(1, max(0, (value - floor) / Self.rangeDb)) * 100).rounded())
        }

        // Beat: bass energy jumps well above its average over the last ~1.4 s.
        var bass: Float = 0
        for b in bassBins { bass += power[b] }
        bass /= Float(bassBins.count)
        let average = bassHistory.isEmpty ? bass : bassHistory.reduce(0, +) / Float(bassHistory.count)
        sinceBeat += 1
        if !silent, bassHistory.count > 10, bass > average * 1.4, bass > lastBass, sinceBeat >= 9 {
            beats += 1
            sinceBeat = 0
        }
        lastBass = bass
        bassHistory.append(bass)
        if bassHistory.count > 43 { bassHistory.removeFirst() }

        onFrame(bands, beats)
    }
}
