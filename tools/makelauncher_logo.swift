// Generates a plain dark Strayed VEAPT launcher icon: black rounded square + mint "SV" text.
import Cocoa
let N: Int = 512
let w = CGFloat(N), h = CGFloat(N)
let cs = CGColorSpaceCreateDeviceRGB()
var px = [UInt8](repeating: 0, count: N * N * 4)
let ctx = CGContext(data: &px, width: N, height: N, bitsPerComponent: 8, bytesPerRow: N * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
// background
ctx.setFillColor(red: 0.047, green: 0.051, blue: 0.063, alpha: 1)  // #0C0D10
ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
// rounded panel inset with mint border
let inset: CGFloat = 36, r: CGFloat = 72
let panel = CGRect(x: inset, y: inset, width: w - inset * 2, height: h - inset * 2)
let path = CGPath(roundedRect: panel, cornerWidth: r, cornerHeight: r, transform: nil)
ctx.addPath(path); ctx.setFillColor(red: 0.078, green: 0.082, blue: 0.098, alpha: 1); ctx.fillPath()
ctx.addPath(path); ctx.setStrokeColor(red: 0.176, green: 0.831, blue: 0.486, alpha: 1); ctx.setLineWidth(6); ctx.strokePath()
// SV text centered
let font = NSFont.systemFont(ofSize: 220, weight: .heavy)
let attrs: [NSAttributedString.Key: Any] = [
    .font: font,
    .foregroundColor: NSColor(red: 0.176, green: 0.831, blue: 0.486, alpha: 1),
    .kern: -8
]
let str = NSAttributedString(string: "SV", attributes: attrs)
let sz = str.size()
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
str.draw(at: NSPoint(x: (w - sz.width) / 2, y: (h - sz.height) / 2 - 12))
NSGraphicsContext.restoreGraphicsState()
// write PNG
let img = ctx.makeImage()!
let rep = NSBitmapImageRep(cgImage: img)
let data = rep.representation(using: .png, properties: [:])!
try! data.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
