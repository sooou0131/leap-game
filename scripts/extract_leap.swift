import Foundation
import PDFKit

struct RowTarget: Decodable {
    let id: Int
    let page: Int
    let rBot: Double
    let rTop: Double
    let margin: Double
}

struct RawWordEntry: Encodable {
    let id: Int
    let word: String
    let full: String
}

let args = CommandLine.arguments
let startPage = args.count > 1 ? (Int(args[1]) ?? 0) : 0
let endPageArg = args.count > 2 ? (Int(args[2]) ?? 9999) : 9999
let outPathArg = args.count > 3 ? args[3] : "/Users/k20250381/Documents/leap game/scripts/leap_raw.json"

let projectDir = URL(fileURLWithPath: "/Users/k20250381/Documents/leap game")
let targetsUrl = projectDir.appendingPathComponent("scripts/leap_row_targets.json")
let outUrl = URL(fileURLWithPath: outPathArg)
let pdfUrl = URL(fileURLWithPath: "/Users/k20250381/Desktop/LEAP.pdf")

let targetsData = try Data(contentsOf: targetsUrl)
let allTargets = try JSONDecoder().decode([RowTarget].self, from: targetsData)

var targetsByPage: [Int: [RowTarget]] = [:]
for t in allTargets {
    if t.page >= startPage && t.page < endPageArg {
        targetsByPage[t.page, default: []].append(t)
    }
}

guard let doc = PDFDocument(url: pdfUrl) else {
    fatalError("Could not open LEAP.pdf")
}

func cleanColText(_ text: String?) -> String {
    guard let text = text else { return "" }
    return text
        .replacingOccurrences(of: "\r\n", with: "\n")
        .replacingOccurrences(of: "\r", with: "\n")
        .trimmingCharacters(in: .whitespacesAndNewlines)
}

var results: [RawWordEntry] = []

for pIdx in targetsByPage.keys.sorted() {
    guard let page = doc.page(at: pIdx), let pageTargets = targetsByPage[pIdx] else { continue }
    let mediaBounds = page.bounds(for: .mediaBox)
    guard let sel = page.selection(for: mediaBounds) else { continue }

    var lines: [(x: CGFloat, midY: CGFloat, text: String)] = []
    for line in sel.selectionsByLine() {
        let b = line.bounds(for: page)
        let txt = cleanColText(line.string)
        if !txt.isEmpty {
            lines.append((x: b.origin.x, midY: b.midY, text: txt))
        }
    }

    for row in pageTargets {
        var col1Parts: [String] = []
        var col2Parts: [(y: CGFloat, text: String)] = []
        var col3Parts: [(y: CGFloat, text: String)] = []

        for l in lines {
            if Double(l.midY) < row.rBot || Double(l.midY) > row.rTop { continue }
            if l.x < 215.0 {
                let parts = l.text.split(separator: " ", maxSplits: 1).map(String.init)
                if parts.count == 2, let n = Int(parts[0]), n == row.id {
                    col1Parts.append(parts[0])
                    col2Parts.append((l.midY, parts[1]))
                } else {
                    col1Parts.append(l.text)
                }
            } else if l.x < 368.0 {
                col2Parts.append((l.midY, l.text))
            } else {
                col3Parts.append((l.midY, l.text))
            }
        }

        let idStr = col1Parts.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        guard let parsedId = Int(idStr), parsedId == row.id else {
            fputs("WARN: row \(row.id) on page \(pIdx) col1='\(idStr)'\n", stderr)
            continue
        }

        col2Parts.sort { $0.y > $1.y }
        col3Parts.sort { $0.y > $1.y }

        let wordStr = col2Parts.map { $0.text }.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        let fullStr = col3Parts.map { $0.text }.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)

        results.append(RawWordEntry(id: parsedId, word: wordStr, full: fullStr))
    }
}

let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
let jsonData = try encoder.encode(results)
try jsonData.write(to: outUrl)
print("Pages [\(startPage)..<\(endPageArg)] extracted \(results.count) words")
