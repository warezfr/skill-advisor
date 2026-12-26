// Dessine l'icône de l'application : la tête de la mascotte sur sa pile de plaques.
// Usage : swift mac/Support/icon.swift <dossier.iconset>, puis iconutil -c icns <dossier.iconset>
import AppKit

let out = URL(filePath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

func color(_ hex: Int, _ alpha: CGFloat = 1) -> NSColor {
    NSColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: alpha)
}
func plate(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat, _ c: NSColor) {
    c.setFill()
    NSBezierPath(roundedRect: NSRect(x: x, y: y, width: w, height: h), xRadius: r, yRadius: r).fill()
}

for (name, size) in [("16x16", 16), ("16x16@2x", 32), ("32x32", 32), ("32x32@2x", 64), ("128x128", 128), ("128x128@2x", 256), ("256x256", 256), ("256x256@2x", 512), ("512x512", 512), ("512x512@2x", 1024)] {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let t = NSAffineTransform()
    t.scale(by: CGFloat(size) / 1024)
    t.concat()
    // Gabarit des icônes macOS : carré arrondi de 824 points dans 1024. L'origine est en bas à gauche.
    let card = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186)
    color(0xFFD23E).setFill()
    card.fill()
    card.addClip()
    plate(222, 178, 580, 158, 64, color(0x1D56C9))
    plate(216, 316, 592, 158, 64, color(0x2F8FE8))
    plate(210, 454, 604, 158, 64, color(0x63C3F2))
    plate(204, 592, 616, 214, 84, .white)
    color(0x14213D).setFill()
    for x: CGFloat in [404, 620] { NSBezierPath(ovalIn: NSRect(x: x - 29, y: 674, width: 58, height: 78)).fill() }
    color(0xFF9C8F, 0.85).setFill()
    for x: CGFloat in [312, 712] { NSBezierPath(ovalIn: NSRect(x: x - 26, y: 638, width: 52, height: 52)).fill() }
    let smile = NSBezierPath()
    smile.move(to: NSPoint(x: 452, y: 664))
    smile.curve(to: NSPoint(x: 572, y: 664), controlPoint1: NSPoint(x: 480, y: 620), controlPoint2: NSPoint(x: 544, y: 620))
    smile.lineWidth = 17
    smile.lineCapStyle = .round
    color(0x14213D).setStroke()
    smile.stroke()
    NSGraphicsContext.current = nil
    try rep.representation(using: .png, properties: [:])!.write(to: out.appending(path: "icon_\(name).png"))
}
