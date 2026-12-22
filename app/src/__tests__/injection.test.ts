/**
 * @jest-environment node
 */
// Runs the exact script Refresh injects into the WebView against the mock scorecard page,
// and checks that one message comes back with a payload the app accepts.
import fs from "fs";
import path from "path";
import { JSDOM } from "jsdom";

import { buildInjection, parseMessage, readPayload } from "@/lib/refresh";

const FIXTURES = path.join(__dirname, "..", "..", "..", "mobile", "fixtures");

function run(html: string, opts: { capture: boolean; maxAttempts?: number }): Promise<string[]> {
  const dom = new JSDOM(html, { url: "https://cricheroes.com/scorecard/9001/x/y/scorecard", runScripts: "outside-only" });
  Object.defineProperty(dom.window.HTMLElement.prototype, "innerText", {
    get() {
      return this.textContent;
    },
  });
  const messages: string[] = [];
  return new Promise((resolve) => {
    (dom.window as unknown as { ReactNativeWebView: unknown }).ReactNativeWebView = {
      postMessage: (m: string) => {
        messages.push(m);
        // Give a stray second message a chance to show up before resolving.
        setTimeout(() => resolve(messages), 50);
      },
    };
    dom.window.eval(buildInjection(opts));
  });
}

describe("refresh injection", () => {
  it("extracts the mock page in one message", async () => {
    const html = fs.readFileSync(path.join(FIXTURES, "mock.html"), "utf8");
    const messages = await run(html, { capture: false });
    expect(messages).toHaveLength(1);
    const msg = parseMessage(messages[0])!;
    expect(msg.ok).toBe(true);
    expect(msg.html).toBeUndefined();
    const read = readPayload(msg);
    expect("payload" in read && read.payload.innings.map((i) => i.batting_team)).toEqual(["Spartans XI", "Rivals"]);
    const expected = JSON.parse(fs.readFileSync(path.join(FIXTURES, "mock.expected.json"), "utf8"));
    expect(msg.payload).toEqual(expected);
  });

  it("retries then reports failure, with the page when capturing", async () => {
    const messages = await run("<html><head><title>Just a moment...</title></head><body>checking</body></html>", {
      capture: true,
      maxAttempts: 2,
    });
    expect(messages).toHaveLength(1);
    const msg = parseMessage(messages[0])!;
    expect(msg).toMatchObject({ ok: false, attempts: 2, title: "Just a moment..." });
    expect(msg.html).toContain("checking");
  }, 10000);
});

describe("extractor-source.ts", () => {
  it("matches mobile/scorecard-extractor.js (run npm run sync-extractor)", () => {
    const { EXTRACTOR_SOURCE } = jest.requireActual("@/lib/extractor-source");
    const file = fs.readFileSync(path.join(__dirname, "..", "..", "..", "mobile", "scorecard-extractor.js"), "utf8");
    expect(EXTRACTOR_SOURCE).toBe(file.replace(/\r\n/g, "\n"));
  });
});
