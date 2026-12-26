import SwiftUI

/// Mouvement de la mascotte : un ressort par grandeur, avancé à chaque image. Hors de l'observation SwiftUI,
/// pour que bouger les yeux ne redessine que la mascotte.
final class MascotMotion {
    struct Spring {
        var value: Double, speed = 0.0
        mutating func step(to goal: Double, _ dt: Double, stiffness k: Double = 170, damping c: Double = 15) {
            speed += (k * (goal - value) - c * speed) * dt
            value += speed * dt
        }
    }
    /// Position du pointeur par rapport à la mascotte, de −1 à 1.
    var pointer = CGPoint.zero
    private(set) var time = 0.0
    private var last: Date?
    private var hopStart = -10.0
    var mess = Spring(value: 0), width = Spring(value: 30), height = Spring(value: 154), curve = Spring(value: 0), brow = Spring(value: 0)
    var eyeX = Spring(value: 0), eyeY = Spring(value: 0)

    func hop() { hopStart = time }

    /// Hauteur du saut : deux rebonds qui s'éteignent.
    var lift: Double {
        let t = (time - hopStart) / 0.8
        guard t >= 0, t < 1 else { return 0 }
        return abs(sin(t * .pi * 2)) * 44 * (1 - t)
    }
    var blink: Double {
        let t = time.truncatingRemainder(dividingBy: 3.7)
        return t > 0.1 && t < 0.22 ? 0.1 : 1
    }

    func step(to date: Date, mood: Mood, still: Bool) {
        let dt = min(0.034, max(0, last.map { date.timeIntervalSince($0) } ?? 0))
        last = date
        let g: (mess: Double, w: Double, y: Double, c: Double, brow: Double) = switch mood {
        case .happy: (mess: 0.0, w: 35.0, y: 152.0, c: 34.0, brow: 0.0)
        case .relieved: (3, 27, 157, 15, 0)
        case .neutral: (6, 25, 160, 0, 0)
        case .sad: (10, 26, 164, -11, 0.6)
        case .worried: (15, 29, 168, -20, 1)
        case .thinking: (4, 13, 160, 2, 0)
        }
        #if DEBUG
        if let gaze = Rehearsal.gaze { pointer = gaze }
        #endif
        // La mascotte lève les yeux quand elle réfléchit.
        let look = mood == .thinking ? CGPoint(x: 0.5, y: -0.9) : pointer
        if still {
            mess.value = g.mess; width.value = g.w; height.value = g.y; curve.value = g.c; brow.value = g.brow
            eyeX.value = 0; eyeY.value = 0
            return
        }
        time += dt
        // Deux petits pas : le ressort reste stable même quand une image est sautée.
        for _ in 0..<2 {
            mess.step(to: g.mess, dt / 2, damping: 9)
            width.step(to: g.w, dt / 2)
            height.step(to: g.y, dt / 2)
            curve.step(to: g.c, dt / 2, damping: 11)
            brow.step(to: g.brow, dt / 2, damping: 26)
            eyeX.step(to: look.x * 13, dt / 2, damping: 22)
            eyeY.step(to: look.y * 9, dt / 2, damping: 22)
        }
    }
}

/// La mascotte : quatre plaques, une par partie de la note d'un skill. Plus il reste de points, plus la pile penche.
struct MascotView: View {
    var mood: Mood
    var cheers: Int
    var motion: MascotMotion
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.controlActiveState) private var active
    /// Fenêtre en arrière-plan : la mascotte finit son geste, puis se repose, et le processeur aussi.
    @State private var resting = false

    private struct Cue: Equatable { var mood: Mood, cheers: Int, active: Bool }

    private static let size = CGSize(width: 430, height: 470)

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 60, paused: still || resting)) { timeline in
            Canvas { ctx, size in
                motion.step(to: timeline.date, mood: mood, still: still)
                let scale = min(size.width / Self.size.width, size.height / Self.size.height)
                ctx.translateBy(x: (size.width - Self.size.width * scale) / 2, y: size.height - Self.size.height * scale)
                ctx.scaleBy(x: scale, y: scale)
                draw(&ctx)
            }
        }
        .aspectRatio(Self.size, contentMode: .fit)
        .onChange(of: cheers) { if !still { motion.hop() } }
        .task(id: Cue(mood: mood, cheers: cheers, active: active != .inactive)) {
            resting = false
            guard active == .inactive else { return }
            try? await Task.sleep(for: .seconds(2.5))
            if !Task.isCancelled { resting = true }
        }
        .accessibilityElement()
        .accessibilityLabel("Mascotte, \(mood.spoken)")
        .accessibilityAddTraits(.isImage)
    }

    private func draw(_ ctx: inout GraphicsContext) {
        let lift = motion.lift, breath = still ? 0 : sin(motion.time * 2) * 4
        ctx.fill(Path(ellipseIn: CGRect(x: 65 + lift, y: 434, width: 300 - lift * 2, height: 30)), with: .color(.ink.opacity(0.16)))

        let plates: [(Color, Double)] = [(Color(hex: 0x1D56C9), 0), (Color(hex: 0x2F8FE8), -1), (Color(hex: 0x63C3F2), 1), (.white, -0.4)]
        var face = CGPoint.zero
        for (i, plate) in plates.enumerated() {
            let n = Double(i)
            let shift = CGPoint(x: plate.1 * motion.mess.value, y: -lift * (1 + n * 0.14) + breath * n * 0.5)
            if i == 3 { face = shift }
            let box = CGRect(x: 45 - n * 2 + shift.x, y: 344 - n * 88 + shift.y, width: 340 + n * 4, height: 98)
            ctx.fill(Path(roundedRect: box, cornerRadius: 38, style: .continuous), with: .color(plate.0))
            if i < 3 {
                ctx.fill(Path(roundedRect: CGRect(x: box.minX + 26, y: box.minY + 12, width: 120, height: 13), cornerRadius: 6.5), with: .color(.white.opacity(0.35)))
            }
        }

        ctx.translateBy(x: face.x, y: face.y)
        for x in [122.0, 308.0] {
            ctx.fill(Path(ellipseIn: CGRect(x: x - 13, y: 133, width: 26, height: 26)), with: .color(Color(hex: 0xFF9C8F).opacity(0.8)))
        }
        let open = still || resting ? 1 : motion.blink
        for x in [160.0, 270.0] {
            let c = CGPoint(x: x + motion.eyeX.value, y: 122 + motion.eyeY.value)
            ctx.fill(Path(ellipseIn: CGRect(x: c.x - 15, y: c.y - 20 * open, width: 30, height: 40 * open)), with: .color(.ink))
            if open == 1 { ctx.fill(Path(ellipseIn: CGRect(x: c.x - 0.5, y: c.y - 13.5, width: 11, height: 11)), with: .color(.white)) }
        }
        let line = StrokeStyle(lineWidth: 7, lineCap: .round)
        let w = motion.width.value, y = motion.height.value
        ctx.stroke(Path { p in
            p.move(to: CGPoint(x: 215 - w, y: y))
            p.addQuadCurve(to: CGPoint(x: 215 + w, y: y), control: CGPoint(x: 215, y: y + motion.curve.value))
        }, with: .color(.ink), style: line)
        if motion.brow.value > 0.02 {
            ctx.stroke(Path { p in
                p.move(to: CGPoint(x: 138, y: 92)); p.addLine(to: CGPoint(x: 172, y: 83))
                p.move(to: CGPoint(x: 292, y: 92)); p.addLine(to: CGPoint(x: 258, y: 83))
            }, with: .color(.ink.opacity(min(1, motion.brow.value))), style: line)
        }
    }
}

/// Petite tête d'un jour de la semaine. Sans mesure ce jour-là : un simple contour.
struct DayFace: View {
    var count: Int?

    var body: some View {
        Canvas { ctx, size in
            let box = CGRect(x: 1.5, y: 4, width: size.width - 3, height: size.height - 8)
            let shape = Path(roundedRect: box, cornerRadius: 11, style: .continuous)
            guard let count else {
                ctx.stroke(shape, with: .color(.white.opacity(0.35)), style: StrokeStyle(lineWidth: 1.5, dash: [3, 3]))
                return
            }
            let n = min(count, 4)
            ctx.fill(shape, with: .color([Color.mint, .butter, Color(hex: 0xFFAE5C), Color(hex: 0xFF8A6E), Color(hex: 0xFF6F5C)][n]))
            for x in [12.0, 22.0] { ctx.fill(Path(ellipseIn: CGRect(x: x - 2.2, y: 12.8, width: 4.4, height: 4.4)), with: .color(.ink)) }
            let y = n == 0 ? 20.0 : n < 3 ? 21.5 : 23.5, bend = n == 0 ? 5.0 : n < 3 ? 0 : -5
            ctx.stroke(Path { p in
                p.move(to: CGPoint(x: 11.5, y: y))
                p.addQuadCurve(to: CGPoint(x: 22.5, y: y), control: CGPoint(x: 17, y: y + bend))
            }, with: .color(.ink), style: StrokeStyle(lineWidth: 2, lineCap: .round))
        }
        .frame(width: 34, height: 34)
    }
}

/// Confettis d'un point réglé. Rien n'est animé en dehors de la seconde et demie qui suit.
struct Confetti: View {
    var cheers: Int
    @State private var start: Date?
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        TimelineView(.animation(paused: start == nil)) { timeline in
            Canvas { ctx, size in
                guard let start else { return }
                let t = timeline.date.timeIntervalSince(start) / 1.5
                guard t >= 0, t < 1 else { return }
                let colors: [Color] = [Color(hex: 0xF0503C), Color(hex: 0x2F7DE0), .white, Color(hex: 0x8A5BD1), .leaf]
                for i in 0..<16 {
                    // Dispersion fixe, dérivée du numéro du confetti : pas de hasard à garder entre deux images.
                    let a = Double(i) * 2.399 + Double(cheers), reach = 150 + Double(i * 53 % 230)
                    let out = 1 - pow(1 - t, 3)
                    var c = ctx
                    c.opacity = 1 - t * t
                    c.translateBy(x: size.width * 0.27 + cos(a) * reach * out, y: size.height * 0.5 + sin(a) * reach * 0.8 * out + 240 * t * t)
                    c.rotate(by: .radians(a + t * 9))
                    c.fill(Path(roundedRect: CGRect(x: -17, y: -6, width: 34, height: 12), cornerRadius: 5), with: .color(colors[i % 5]))
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .task(id: cheers) {
            guard cheers > 0, !still else { return }
            start = .now
            try? await Task.sleep(for: .seconds(1.6))
            if !Task.isCancelled { start = nil }
        }
    }
}
