// Run on a Mac with a loopback HTTP server serving desktop/dist.
// swift scripts/check-macos-webkit.swift http://127.0.0.1:1478/ [radio-fixture.js]
// Production JS/CSS, real WKWebView; only native IPC and image bytes are fixtures.
import AppKit
import Foundation
import WebKit

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data(("FAIL: " + message + "\n").utf8))
    exit(1)
}

guard (2...3).contains(CommandLine.arguments.count), let page = URL(string: CommandLine.arguments[1]),
      page.scheme == "http", page.host == "127.0.0.1", page.port != nil else {
    fail("expected a local HTTP server serving desktop/dist")
}

final class FixtureImages: NSObject, WKURLSchemeHandler {
    var targets = [String]()
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url,
              url.path.hasPrefix("/img/"),
              let encoded = String(url.path.dropFirst(5)).removingPercentEncoding,
              let bytes = Data(base64Encoded: encoded),
              let targets = (try? JSONSerialization.jsonObject(with: bytes)) as? [String],
              let target = targets.first else { fail("unexpected synthetic artwork URL") }
        self.targets.append(target)
        if target != "https://i1.sndcdn.com/artworks-fixture-large.jpg" {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let gif = Data(base64Encoded: "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")!
        task.didReceive(URLResponse(url: url, mimeType: "image/gif", expectedContentLength: gif.count, textEncodingName: nil))
        task.didReceive(gif)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

func until(_ description: String, seconds: TimeInterval = 17, _ check: () -> Bool) {
    let end = Date().addingTimeInterval(seconds)
    while !check() {
        if Date() >= end { fail(description) }
        RunLoop.current.run(until: Date().addingTimeInterval(0.06))
    }
}
func evaluate(_ view: WKWebView, _ js: String) -> Any? {
    var complete = false
    var value: Any?
    view.evaluateJavaScript(js) { result, _ in value = result; complete = true }
    until("JavaScript evaluation stalled", seconds: 4) { complete }
    return value
}
func truth(_ view: WKWebView, _ js: String) -> Bool {
    evaluate(view, js) as? Bool == true
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let ruleSource = """
[{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},{"trigger":{"url-filter":"^http://127[.]0[.]0[.]1:\(page.port!)/"},"action":{"type":"ignore-previous-rules"}}]
"""
var rules: WKContentRuleList?
WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "startup-fixture-loopback-only", encodedContentRuleList: ruleSource) { list, error in
    if let error = error { fail("content rules: \(error)") }
    rules = list
}
until("could not disable external web traffic") { rules != nil }

for mode in ["healthy", "stalledPort", "malformedState"] {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.userContentController.add(rules!)
    let images = FixtureImages()
    config.setURLSchemeHandler(images, forURLScheme: "scproxy")
    config.userContentController.addUserScript(WKUserScript(source: """
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener(){}};
    window.__TAURI_INTERNALS__ = {
      metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},
      transformCallback:()=>1, unregisterCallback:()=>{}, invoke:async cmd=>{
        if (cmd==='get_server_ports') return '\(mode)'==='stalledPort' ? new Promise(()=>{}) : [1,2,'k1'];
        if (cmd==='plugin:window|scale_factor') return new Promise(()=>{});
        if (cmd==='plugin:fs|exists') return false;
        if (cmd==='plugin:event|listen') return 42;
        if (cmd==='track_list_cached'||cmd==='audio_list_devices') return [];
        return null;
      }};
    // Pin locale so assertions do not depend on the CI runner language.
    localStorage.setItem('__sc_store_sc-settings',JSON.stringify({state:{language:'en'},version:22}));
    if ('\(mode)'==='malformedState') localStorage.setItem('__sc_store_sc-auth','!');
    """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 900, height: 640), configuration: config)
    let window = NSWindow(contentRect: view.frame, styleMask: [.titled], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = view
    window.orderFrontRegardless()
    view.load(URLRequest(url: page))
    if mode == "healthy" {
        until("first-run login did not become interactive with zoom IPC stalled") {
            truth(view, "Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Play downloads without signing in'))")
        }
        _ = evaluate(view, """
        (()=>{const img=new Image(); img.id='fixture-image'; img.src='https://i1.sndcdn.com/artworks-fixture-t300x300.jpg'; document.body.appendChild(img); return true})()
        """)
        until("failed resize and lower-res fallback did not recover") {
            truth(view, "document.getElementById('fixture-image')?.naturalWidth===1")
        }
        guard images.targets == ["https://i1.sndcdn.com/artworks-fixture-t300x300.jpg","https://i1.sndcdn.com/artworks-fixture-large.jpg"] else {
            fail("unexpected image retry count/order")
        }
        _ = evaluate(view, "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Play downloads without signing in')).click()")
        until("offline control did not navigate") { truth(view, "location.pathname==='/offline'") }
    } else {
        let detail = mode == "stalledPort" ? "native services" : "saved session"
        until("missing actionable timeout for " + detail) {
            truth(view, "document.body.innerText.includes('Startup timeout: \(detail)') && !!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Reload')")
        }
    }
    window.orderOut(nil)
    print("PASS: real macOS WKWebView, " + mode)
}

// Exercise post-paint interaction with an authenticated but fully synthetic large library.
// This uses real WKWebView UI and local fixtures only, not a live account or real playback.
if CommandLine.arguments.count == 3 {
    let path = CommandLine.arguments[2]
    guard let fixture = try? String(contentsOfFile: path, encoding: .utf8) else {
        fail("could not read the synthetic radio fixture")
    }
    let script = fixture + """
    localStorage.setItem('__sc_store_sc-settings', JSON.stringify({
        state: {language: 'en', startupPage: 'home', soundwaveYtm: true}, version: 22
    }));
    probe.audioStarts = [];
    const fixtureInvoke = window.__TAURI_INTERNALS__.invoke;
    window.__TAURI_INTERNALS__.invoke = (command, args, options) => {
        if (['audio_play', 'audio_load_file', 'audio_load_stream'].includes(command)) {
            probe.audioStarts.push(command);
        }
        return fixtureInvoke(command, args, options);
    };
    """
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.userContentController.add(rules!)
    config.userContentController.addUserScript(WKUserScript(
        source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true
    ))
    let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1200, height: 800), configuration: config)
    let window = NSWindow(contentRect: view.frame, styleMask: [.titled], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = view
    window.orderFrontRegardless()
    view.load(URLRequest(url: page))
    until("signed-in Home and bulk likes did not become ready", seconds: 30) {
        truth(view, "location.pathname==='/home' && window.probe?.bulk.length>0 && !!document.querySelector('a[href=\"/liked\"]')")
    }
    let findControl = "Array.from(document.querySelectorAll('main button[aria-pressed]')).find(b=>b.textContent.trim()==='Focus')"
    until("Focus control did not appear during library loading") {
        truth(view, "!!(\(findControl))")
    }
    _ = evaluate(view, "(\(findControl)).click(); true")
    until("Home did not respond to changing the wave filter", seconds: 5) {
        truth(view, "(\(findControl))?.getAttribute('aria-pressed')==='true'")
    }
    until("large synthetic library did not reach its held last page", seconds: 40) {
        truth(view, "typeof probe.releaseLast==='function' && probe.radio.length>=5")
    }
    guard truth(view, "probe.radio.length===5 && probe.audioStarts.length===0") else {
        fail("partial pages restarted radio or started playback")
    }
    _ = evaluate(view, "probe.releaseLast(); true")
    until("the complete library did not refresh the radio once", seconds: 15) {
        truth(view, "probe.radio.length>=10")
    }
    guard truth(view, "probe.radio.length===10 && probe.bulk.length===50 && probe.bulk.every((p,i)=>p===i) && probe.audioStarts.length===0") else {
        fail("unexpected duplicate library pages, radio batches or playback")
    }
    window.orderOut(nil)
    print("PASS: real macOS WKWebView, filter input and 10,000 synthetic likes")
}
