import AppKit
import CoreGraphics

let root = CommandLine.arguments[1]
func draw(_ file: String, _ size: Int, icon: Bool) {
    let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
    let c = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                      space: rgb, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    func col(_ r: Double, _ g: Double, _ b: Double) -> CGColor { CGColor(red: r, green: g, blue: b, alpha: 1) }
    c.scaleBy(x: Double(size) / 1024, y: Double(size) / 1024)
    c.setFillColor(col(0.14,0.27,0.25))
    c.fill(CGRect(x: 0,y: 0,width: 1024,height: 1024))
    if icon {
        c.setFillColor(col(0.19,0.35,0.30))
        c.fillEllipse(in: CGRect(x: 94,y: 135,width: 838,height: 766))
        c.fillEllipse(in: CGRect(x: 132,y: 190,width: 762,height: 674))
        c.setStrokeColor(col(0.42,0.62,0.51))
        c.setLineWidth(16)
        c.setLineCap(.round)
        for (x,y) in [(207.0,226.0),(460.0,174.0),(668.0,238.0)] {
            c.move(to: CGPoint(x:x,y:y))
            c.addQuadCurve(to: CGPoint(x:x+158,y:y+8),control: CGPoint(x:x+79,y:y+31))
            c.strokePath()
        }
        c.setFillColor(col(0.88,0.47,0.36))
        let p=CGMutablePath()
        p.move(to: CGPoint(x:194,y:443))
        p.addCurve(to:CGPoint(x:253,y:610),control1:CGPoint(x:185,y:486),control2:CGPoint(x:213,y:555))
        p.addCurve(to:CGPoint(x:459,y:707),control1:CGPoint(x:255,y:730),control2:CGPoint(x:369,y:798))
        p.addQuadCurve(to:CGPoint(x:568,y:704),control:CGPoint(x:512,y:665))
        p.addCurve(to:CGPoint(x:773,y:608),control1:CGPoint(x:650,y:799),control2:CGPoint(x:777,y:727))
        p.addCurve(to:CGPoint(x:842,y:414),control1:CGPoint(x:837,y:537),control2:CGPoint(x:849,y:472))
        p.addQuadCurve(to:CGPoint(x:790,y:359),control:CGPoint(x:921,y:401))
        p.addQuadCurve(to:CGPoint(x:206,y:375),control:CGPoint(x:654,y:261))
        p.addQuadCurve(to:CGPoint(x:194,y:443),control:CGPoint(x:191,y:396))
        p.closeSubpath()
        c.addPath(p); c.fillPath()
        for (x,y) in [(264.0,318.0),(348.0,304.0),(605.0,304.0),(688.0,318.0)] { c.fillEllipse(in:CGRect(x:x,y:y,width:86,height:104)) }
        c.setFillColor(col(0.20,0.16,0.12))
        for x in [384.0,592.0] {
            c.addPath(CGPath(roundedRect:CGRect(x:x,y:472,width:48,height:97),cornerWidth:24,cornerHeight:24,transform:nil))
            c.fillPath()
        }
    }
    let bitmap = NSBitmapImageRep(cgImage: c.makeImage()!)
    try! bitmap.representation(using: .png,properties:[:])!.write(to: URL(fileURLWithPath:root+"/"+file))
}
draw("AppIcon.appiconset/AppIcon-512@2x.png",1024,icon:true)
for name in ["splash-2732x2732.png","splash-2732x2732-1.png","splash-2732x2732-2.png"] {
    draw("Splash.imageset/"+name,256,icon:false)
}
