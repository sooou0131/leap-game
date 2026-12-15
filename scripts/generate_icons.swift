import AppKit
import CoreGraphics
import Foundation

func renderIcon(size: Int, maskable: Bool, outPath: String) {
    let s = CGFloat(size)
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: size * 4,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else {
        fatalError("Failed to create CGContext")
    }

    let bgGreen = CGColor(red: 0.118, green: 0.337, blue: 0.247, alpha: 1.0) // #1E563F
    let woodRim = CGColor(red: 0.56, green: 0.38, blue: 0.22, alpha: 1.0)
    let innerBoard = CGColor(red: 0.095, green: 0.275, blue: 0.20, alpha: 1.0)
    let chalkYellow = NSColor(red: 0.99, green: 0.87, blue: 0.42, alpha: 1.0)
    let chalkWhite = NSColor(red: 0.96, green: 0.98, blue: 0.96, alpha: 1.0)

    if maskable {
        ctx.setFillColor(bgGreen)
        ctx.fill(CGRect(x: 0, y: 0, width: s, height: s))
    } else {
        let radius = s * 0.22
        let path = CGPath(roundedRect: CGRect(x: 0, y: 0, width: s, height: s), cornerWidth: radius, cornerHeight: radius, transform: nil)
        ctx.addPath(path)
        ctx.clip()
        ctx.setFillColor(bgGreen)
        ctx.fill(CGRect(x: 0, y: 0, width: s, height: s))
    }

    // Subtle wooden chalk tray at bottom
    let trayMargin = maskable ? s * 0.18 : s * 0.12
    let trayHeight = s * 0.06
    let trayY = maskable ? s * 0.18 : s * 0.10
    let innerPath = CGPath(
        roundedRect: CGRect(x: trayMargin * 0.5, y: trayY, width: s - trayMargin, height: s - trayY * 2),
        cornerWidth: s * 0.08,
        cornerHeight: s * 0.08,
        transform: nil
    )
    ctx.setFillColor(innerBoard)
    ctx.addPath(innerPath)
    ctx.fillPath()

    ctx.setFillColor(woodRim)
    ctx.fill(CGRect(x: trayMargin * 0.8, y: trayY, width: s - trayMargin * 1.6, height: trayHeight))

    // Draw crisp typography via NSGraphicsContext
    NSGraphicsContext.saveGraphicsState()
    let nsCtx = NSGraphicsContext(cgContext: ctx, flipped: false)
    NSGraphicsContext.current = nsCtx

    let scale = maskable ? 0.72 : 0.88
    let leapFont = NSFont.systemFont(ofSize: s * 0.27 * scale, weight: .bold)
    let leapAttrs: [NSAttributedString.Key: Any] = [
        .font: leapFont,
        .foregroundColor: chalkWhite
    ]
    let leapStr = NSAttributedString(string: "LEAP", attributes: leapAttrs)
    let leapSize = leapStr.size()
    leapStr.draw(at: NSPoint(x: (s - leapSize.width) / 2, y: s * 0.50 - leapSize.height * 0.15))

    let subFont = NSFont.systemFont(ofSize: s * 0.115 * scale, weight: .semibold)
    let subAttrs: [NSAttributedString.Key: Any] = [
        .font: subFont,
        .foregroundColor: chalkYellow
    ]
    let subStr = NSAttributedString(string: "2300 MASTER", attributes: subAttrs)
    let subSize = subStr.size()
    subStr.draw(at: NSPoint(x: (s - subSize.width) / 2, y: s * 0.34 - subSize.height * 0.1))

    NSGraphicsContext.restoreGraphicsState()

    guard let cgImg = ctx.makeImage() else { fatalError("Failed makeImage") }
    let rep = NSBitmapImageRep(cgImage: cgImg)
    guard let pngData = rep.representation(using: .png, properties: [:]) else { fatalError("Failed PNG") }
    try! pngData.write(to: URL(fileURLWithPath: outPath))
}

let dir = "/Users/k20250381/Documents/leap game/public/icons"
try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
renderIcon(size: 192, maskable: false, outPath: "\(dir)/icon-192.png")
renderIcon(size: 512, maskable: false, outPath: "\(dir)/icon-512.png")
renderIcon(size: 512, maskable: true, outPath: "\(dir)/icon-maskable-512.png")
renderIcon(size: 180, maskable: false, outPath: "\(dir)/apple-touch-icon.png")
print("Generated PNG icons in \(dir)")
