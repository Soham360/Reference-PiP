import AppKit

private let maxMessageSize = 18 * 1024 * 1024

// Data from the browser can arrive in pieces. Keep reading until the frame is complete.
private func readExactly(_ count: Int) throws -> Data? {
    var data = Data()
    while data.count < count {
        guard let chunk = try FileHandle.standardInput.read(upToCount: count - data.count),
              !chunk.isEmpty else { return nil }
        data.append(chunk)
    }
    return data
}

// The browser expects a four-byte length followed by the JSON message.
private func sendError(_ error: String) {
    guard let data = try? JSONEncoder().encode(["error": error]) else { return }
    var length = UInt32(data.count).littleEndian
    var frame = withUnsafeBytes(of: &length) { Data($0) }
    frame.append(data)
    try? FileHandle.standardOutput.write(contentsOf: frame)
}

// Swift decodes the base64 image text into bytes when it reads the JSON.
private struct Reference: Decodable {
    let png: Data
}

private final class ReferenceScrollView: NSScrollView {
    var onPinch: ((CGFloat) -> Void)?

    override func magnify(with event: NSEvent) {
        super.magnify(with: event)
        onPinch?(magnification)
    }
}

private final class DraggableImageView: NSImageView {
    private var lastDragPoint: NSPoint?

    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        lastDragPoint = event.locationInWindow
    }

    override func mouseDragged(with event: NSEvent) {
        guard let lastDragPoint, let scroll = enclosingScrollView else { return }
        self.lastDragPoint = event.locationInWindow
        let clip = scroll.contentView
        // Measure both points at the current zoom so the image follows the pointer.
        let previous = clip.convert(lastDragPoint, from: nil)
        let current = clip.convert(event.locationInWindow, from: nil)
        let bounds = clip.bounds.offsetBy(dx: previous.x - current.x, dy: previous.y - current.y)
        clip.scroll(to: clip.constrainBoundsRect(bounds).origin)
        scroll.reflectScrolledClipView(clip)
    }

    override func mouseUp(with event: NSEvent) {
        lastDragPoint = nil
    }
}

private final class Viewer: NSObject, NSWindowDelegate {
    private let panel = NSPanel(
        contentRect: NSRect(x: 0, y: 0, width: 420, height: 300),
        styleMask: [.titled, .closable, .resizable, .nonactivatingPanel],
        backing: .buffered, defer: false
    )
    private let scroll = ReferenceScrollView()
    private let imageView = DraggableImageView()
    private let zoom = NSSlider(value: 1, minValue: 1, maxValue: 8, target: nil, action: nil)

    private var controlsHeight: CGFloat = 0

    override init() {
        super.init()
        panel.title = "Reference PiP"
        panel.minSize = NSSize(width: 120, height: 0)
        // Keep the panel available when the user switches Spaces or opens a full-screen app.
        panel.collectionBehavior = [.canJoinAllSpaces, .canJoinAllApplications, .fullScreenAuxiliary]
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.delegate = self
        panel.center()

        // The scroll view lets the user pan when the image is bigger than the panel.
        imageView.imageScaling = .scaleAxesIndependently
        scroll.documentView = imageView
        scroll.hasHorizontalScroller = true
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.drawsBackground = false
        scroll.allowsMagnification = true
        scroll.minMagnification = zoom.minValue
        scroll.maxMagnification = zoom.maxValue
        scroll.onPinch = { [weak self] scale in self?.zoom.doubleValue = scale }
        zoom.target = self
        zoom.action = #selector(applySliderZoom)
        zoom.setAccessibilityLabel("Reference zoom")
        let fit = NSButton(title: "Fit", target: self, action: #selector(resetZoom))
        let controls = NSStackView(views: [fit, zoom])
        controls.spacing = 10
        let controlRowHeight = controls.fittingSize.height
        controlsHeight = controlRowHeight + 14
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
            controls.heightAnchor.constraint(equalToConstant: controlRowHeight),
            controls.topAnchor.constraint(equalTo: scroll.bottomAnchor, constant: 6),
            controls.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 10),
            controls.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -10),
            controls.bottomAnchor.constraint(equalTo: content.bottomAnchor, constant: -8),
        ])
    }

    // Replace the image and reset the zoom while keeping the panel in place.
    func show(_ image: NSImage) {
        imageView.image = image
        let frame = panel.frame
        let scale = min(420 / image.size.width, 270 / image.size.height)
        let size = frameSize(for: image.size, scale: scale)
        var resized = NSRect(x: frame.minX, y: frame.maxY - size.height,
                             width: size.width, height: size.height)
        if let screen = panel.screen ?? NSScreen.main {
            let visible = screen.visibleFrame
            resized.origin.x = max(visible.minX, min(resized.minX, visible.maxX - size.width))
            resized.origin.y = max(visible.minY, min(resized.minY, visible.maxY - size.height))
        }
        panel.setFrame(resized, display: true)
        panel.contentView?.layoutSubtreeIfNeeded()
        resetZoom()
        panel.orderFrontRegardless()
    }

    @objc private func resetZoom() {
        zoom.doubleValue = 1
        scroll.magnification = 1
        updateLayout()
        scroll.contentView.scroll(to: .zero)
        scroll.reflectScrolledClipView(scroll.contentView)
    }

    @objc private func applySliderZoom() {
        let visible = scroll.documentVisibleRect
        scroll.setMagnification(zoom.doubleValue, centeredAt: NSPoint(x: visible.midX, y: visible.midY))
    }

    // Fit the image at 1×. The scroll view scales it from there.
    private func updateLayout() {
        guard let size = imageView.image?.size, size.width > 0, size.height > 0 else { return }
        let available = scroll.contentView.frame.size
        let factor = max(0, min(available.width / size.width, available.height / size.height))
        imageView.setFrameSize(NSSize(width: size.width * factor, height: size.height * factor))
    }

    private var windowChromeHeight: CGFloat {
        controlsHeight + panel.frame.height - panel.contentRect(forFrameRect: panel.frame).height
    }

    // Keep the image area proportional. The title bar and controls keep their own height.
    private func frameSize(for image: NSSize, scale: CGFloat) -> NSSize {
        let chromeHeight = windowChromeHeight
        let visible = (panel.screen ?? NSScreen.main)?.visibleFrame.size ?? NSSize(width: 1200, height: 800)
        let largest = min(visible.width / image.width, (visible.height - chromeHeight) / image.height)
        let smallest = min(largest, max(120 / image.width, 40 / image.height))
        let fitted = min(largest, max(smallest, scale))
        // Keep the controls usable even for an unusually skinny crop.
        return NSSize(width: max(120, image.width * fitted), height: image.height * fitted + chromeHeight)
    }

    func windowWillResize(_ sender: NSWindow, to proposed: NSSize) -> NSSize {
        guard let image = imageView.image?.size else { return proposed }
        let current = sender.frame.size
        let widthChange = proposed.width - current.width
        let heightChange = proposed.height - current.height
        let chromeHeight = windowChromeHeight
        let scale = abs(widthChange) >= abs(heightChange)
            ? proposed.width / image.width
            : (proposed.height - chromeHeight) / image.height
        return frameSize(for: image, scale: scale)
    }

    func windowDidResize(_ notification: Notification) {
        updateLayout()
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
private let viewer = Viewer()
// Read browser messages in the background so the window stays responsive.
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
            // AppKit window updates run on the main thread.
            DispatchQueue.main.async {
                let image = NSImage(size: NSSize(width: bitmap.pixelsWide, height: bitmap.pixelsHigh))
                image.addRepresentation(bitmap)
                viewer.show(image)
            }
        }
    } catch {
        FileHandle.standardError.write(Data("Reference PiP: input closed\n".utf8))
    }
    // End the helper when the browser closes its connection.
    DispatchQueue.main.async { app.terminate(nil) }
}
app.run()
