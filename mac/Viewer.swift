import AppKit

private let maxMessageSize = 18 * 1024 * 1024

private func readExactly(_ count: Int) throws -> Data? {
    var data = Data()
    while data.count < count {
        guard let chunk = try FileHandle.standardInput.read(upToCount: count - data.count),
              !chunk.isEmpty else { return nil }
        data.append(chunk)
    }
    return data
}

private func sendError(_ error: String) {
    guard let data = try? JSONEncoder().encode(["error": error]) else { return }
    var length = UInt32(data.count).littleEndian
    var frame = withUnsafeBytes(of: &length) { Data($0) }
    frame.append(data)
    try? FileHandle.standardOutput.write(contentsOf: frame)
}

private struct Reference: Decodable {
    let png: Data
}

private final class Viewer: NSObject, NSWindowDelegate {
    private let panel = NSPanel(
        contentRect: NSRect(x: 0, y: 0, width: 420, height: 300),
        styleMask: [.titled, .closable, .resizable, .nonactivatingPanel],
        backing: .buffered, defer: false
    )
    private let scroll = NSScrollView()
    private let imageView = NSImageView()
    private let zoom = NSSlider(value: 1, minValue: 1, maxValue: 8, target: nil, action: nil)

    override init() {
        super.init()
        panel.title = "Reference PiP"
        panel.minSize = NSSize(width: 230, height: 150)
        panel.collectionBehavior = [.canJoinAllSpaces, .canJoinAllApplications, .fullScreenAuxiliary]
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.delegate = self
        panel.center()

        imageView.imageScaling = .scaleAxesIndependently
        scroll.documentView = imageView
        scroll.hasHorizontalScroller = true
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.drawsBackground = false
        zoom.target = self
        zoom.action = #selector(updateLayout)
        zoom.setAccessibilityLabel("Reference zoom")
        let fit = NSButton(title: "Fit", target: self, action: #selector(resetZoom))
        let controls = NSStackView(views: [fit, zoom])
        controls.spacing = 10
        let content = NSView()
        panel.contentView = content
        for view in [scroll, controls] {
            view.translatesAutoresizingMaskIntoConstraints = false
            content.addSubview(view)
        }
        NSLayoutConstraint.activate([
            scroll.topAnchor.constraint(equalTo: content.topAnchor),
            scroll.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            controls.topAnchor.constraint(equalTo: scroll.bottomAnchor, constant: 6),
            controls.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 10),
            controls.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -10),
            controls.bottomAnchor.constraint(equalTo: content.bottomAnchor, constant: -8),
        ])
    }

    func show(_ image: NSImage) {
        imageView.image = image
        panel.contentView?.layoutSubtreeIfNeeded()
        resetZoom()
        panel.orderFrontRegardless()
    }

    @objc private func resetZoom() {
        zoom.doubleValue = 1
        updateLayout()
        scroll.contentView.scroll(to: .zero)
        scroll.reflectScrolledClipView(scroll.contentView)
    }

    @objc private func updateLayout() {
        guard let size = imageView.image?.size, size.width > 0, size.height > 0 else { return }
        let available = scroll.contentSize
        let fit = min(available.width / size.width, available.height / size.height)
        let factor = max(0, fit * zoom.doubleValue)
        imageView.setFrameSize(NSSize(width: size.width * factor, height: size.height * factor))
    }

    func windowDidResize(_ notification: Notification) {
        updateLayout()
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
private let viewer = Viewer()
DispatchQueue.global(qos: .userInitiated).async {
    do {
        while let header = try readExactly(4) {
            let count = Int(header.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self).littleEndian })
            guard count > 0, count <= maxMessageSize, let body = try readExactly(count) else { break }
            guard let reference = try? JSONDecoder().decode(Reference.self, from: body),
                  let bitmap = NSBitmapImageRep(data: reference.png),
                  (1...3200).contains(bitmap.pixelsWide), (1...3200).contains(bitmap.pixelsHigh) else {
                sendError("The reference image could not be opened.")
                continue
            }
            DispatchQueue.main.async {
                let image = NSImage(size: NSSize(width: bitmap.pixelsWide, height: bitmap.pixelsHigh))
                image.addRepresentation(bitmap)
                viewer.show(image)
            }
        }
    } catch {
        FileHandle.standardError.write(Data("Reference PiP: input closed\n".utf8))
    }
    DispatchQueue.main.async { app.terminate(nil) }
}
app.run()
