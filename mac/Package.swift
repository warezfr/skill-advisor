// swift-tools-version: 6.2
// Application Mac de Skill Advisor : une interface SwiftUI par-dessus le moteur Node du dépôt (app/server.mjs).
import PackageDescription

let package = Package(
    name: "SkillAdvisor",
    defaultLocalization: "fr",
    platforms: [.macOS(.v14)],
    targets: [
        // Modèle, règles et dialogue avec le moteur : sans interface, donc testable.
        .target(
            name: "SkillAdvisorKit",
            swiftSettings: [.enableUpcomingFeature("NonisolatedNonsendingByDefault")]
        ),
        .executableTarget(
            name: "SkillAdvisor",
            dependencies: ["SkillAdvisorKit"],
            swiftSettings: [
                .defaultIsolation(MainActor.self),
                .enableUpcomingFeature("NonisolatedNonsendingByDefault"),
                .enableUpcomingFeature("InferIsolatedConformances"),
            ]
        ),
        .testTarget(name: "SkillAdvisorKitTests", dependencies: ["SkillAdvisorKit"]),
    ]
)
