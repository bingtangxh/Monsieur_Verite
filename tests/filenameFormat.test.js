const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const settingName = "screenshotFilenameTemplate";
const imageFormatSettingName = "screenshotImageFormat";
const sampleDate = new Date(2026, 0, 2, 3, 4, 5);

function load(values = {}) {
    const context = {
        Windows: { Storage: { ApplicationData: { current: { localSettings: { values } } } } },
        WinJS: { Namespace: { define(name, members) { context[name] = members; } } }
    };
    vm.createContext(context);
    vm.runInContext(read("js/filenameFormat.js"), context);
    return context;
}

test("formats all six local date fields, repeated variables and literal text", () => {
    const api = load().ScreenshotFileNames;
    assert.equal(api.format("{year}{month}{day}{hour}{minute}{second}", sampleDate), "20260102030405.png");
    assert.equal(api.format("截图_{year}{month}{day}_{second}_{second}", sampleDate), "截图_20260102_05_05.png");
    assert.equal(api.format("Screenshot_{year}-{month}-{day}", sampleDate), "Screenshot_2026-01-02.png");
    assert.equal(api.format("Screenshot", sampleDate), "Screenshot.png");
});

test("rejects invalid formats with bilingual errors before changing saved settings", () => {
    const values = { [settingName]: "Saved_{year}" };
    const api = load(values).ScreenshotFileNames;
    const invalid = ["", "   ", "{index}", "{Year}", "{toString}", "{__proto__}", "{}", "{year", "year}",
        "{{year}}", "../Screenshot", "Screenshot/one", "C:\\Screenshot", "{hour}:{minute}",
        'a"b', "a<b", "a>b", "a|b", "a?b", "a*b", "a\nb", "a\u0000b", "CON", "con.txt",
        "PRN", "AUX", "NUL", "COM1", "lpt9.txt", "name.", "name ", "name.png", "name.PNG", "name.jpg", "name.JPEG", "name.bmp", "a".repeat(181)];
    for (const template of invalid) {
        assert.throws(() => api.saveTemplate(template), error => /[\u4e00-\u9fff]/.test(error.message) && /[A-Za-z]/.test(error.message), template);
        assert.equal(values[settingName], "Saved_{year}");
    }
});

test("persists image format, defaults safely, and matches each filename extension", () => {
    const values = {};
    const api = load(values).ScreenshotFileNames;
    assert.equal(api.getImageFormat(), "png");
    for (const imageFormat of ["png", "jpg", "bmp"]) {
        api.saveTemplate("Screenshot_{year}", imageFormat);
        assert.equal(load(values).ScreenshotFileNames.getImageFormat(), imageFormat);
        assert.equal(api.format(api.getTemplate(), sampleDate, imageFormat), "Screenshot_2026." + imageFormat);
    }
    assert.throws(() => api.saveTemplate("Other", "gif"), /PNG, JPG or BMP/);
    assert.equal(values[settingName], "Screenshot_{year}");
    assert.equal(values[imageFormatSettingName], "bmp");
    for (const invalid of ["gif", "jpeg", "PNG", "__proto__", null, 123]) {
        values[imageFormatSettingName] = invalid;
        assert.equal(api.getImageFormat(), "png");
    }
});

test("persists across contexts, falls back for corrupt settings, and propagates storage errors", () => {
    const values = {};
    const api = load(values).ScreenshotFileNames;
    assert.equal(api.getTemplate(), api.defaultTemplate);
    api.saveTemplate("Custom_{year}_{second}");
    assert.equal(load(values).ScreenshotFileNames.getTemplate(), "Custom_{year}_{second}");
    values[settingName] = "{invalid}";
    assert.equal(api.getTemplate(), api.defaultTemplate);
    values[settingName] = 123;
    assert.equal(api.getTemplate(), api.defaultTemplate);
    Object.defineProperty(values, settingName, { set() { throw new Error("settings unavailable"); } });
    assert.throws(() => api.saveTemplate("Screenshot_{day}"), /settings unavailable/);
});

function home(context) {
    let definition;
    context.WinJS.Application = {};
    context.WinJS.UI = { Pages: { define(url, page) { definition = page; } } };
    const nodes = {};
    for (const selector of [".filenameSettings", "#filenameTemplate", "#filenamePreview", "#filenameStatus", "#showDemo", "#demoFlyout", "#demoVideo", "#demoStatus"]) {
        nodes[selector] = {
            events: {}, attributes: {},
            addEventListener(name, handler) { this.events[name] = handler; },
            removeEventListener(name, handler) { assert.equal(this.events[name], handler); delete this.events[name]; },
            setAttribute(name, value) { this.attributes[name] = value; }
        };
    }
    const mediaEvents = [];
    const video = nodes["#demoVideo"];
    video.play = function () { mediaEvents.push("play"); };
    video.pause = function () { mediaEvents.push("pause"); };
    video.load = function () { mediaEvents.push("load"); };
    video.removeAttribute = function (name) { delete this[name]; };
    nodes["#demoFlyout"].winControl = {
        show(anchor, placement) {
            assert.equal(anchor, nodes["#showDemo"]);
            assert.equal(placement, "auto");
            nodes["#demoFlyout"].events.beforeshow();
            nodes["#demoFlyout"].events.aftershow();
        },
        hide() {
            if (nodes["#demoFlyout"].events.beforehide) nodes["#demoFlyout"].events.beforehide();
        }
    };
    const radios = ["png", "jpg", "bmp"].map(value => ({
        value, checked: value === "png", events: {},
        addEventListener(name, handler) { this.events[name] = handler; }
    }));
    vm.runInContext(read("pages/home/home.js"), context);
    definition.ready({ querySelector(selector) { return nodes[selector]; }, querySelectorAll() { return radios; } });
    return {
        input: nodes["#filenameTemplate"], preview: nodes["#filenamePreview"], status: nodes["#filenameStatus"],
        radios,
        video, mediaEvents, demoStatus: nodes["#demoStatus"],
        openDemo() { nodes["#showDemo"].events.click(); },
        hideDemo() { nodes["#demoFlyout"].winControl.hide(); },
        unload() { definition.unload(); },
        selectFormat(value) {
            for (const radio of radios) radio.checked = radio.value === value;
            radios.find(radio => radio.checked).events.change();
        },
        submit() {
            let prevented = false;
            nodes[".filenameSettings"].events.submit({ preventDefault() { prevented = true; } });
            assert.equal(prevented, true);
        }
    };
}

test("demo loads only when opened, autoplays, and releases media on dismiss and unload", () => {
    const page = home(load());
    assert.equal(page.video.src, undefined);
    assert.deepEqual(page.mediaEvents, []);
    page.openDemo();
    assert.equal(page.video.src, "/images/howtouse-h264.mp4");
    assert.deepEqual(page.mediaEvents, ["play"]);
    page.hideDemo();
    assert.equal(page.video.src, undefined);
    assert.deepEqual(page.mediaEvents, ["play", "pause", "load"]);
    page.openDemo();
    assert.deepEqual(page.mediaEvents, ["play", "pause", "load", "play"]);
    page.unload();
    assert.equal(page.video.src, undefined);
    assert.deepEqual(page.mediaEvents, ["play", "pause", "load", "play", "pause", "load"]);
    assert.deepEqual(page.video.events, {});
    page.unload(); // Cleanup is safe if the navigator unloads twice.
});

test("demo handles playback failures and ignores late rejections after dismissal", async () => {
    const page = home(load());
    page.video.play = function () { throw new Error("play blocked"); };
    page.openDemo();
    assert.match(page.demoStatus.textContent, /Could not play automatically/);
    page.hideDemo();
    let rejectPlay;
    page.video.play = function () { return new Promise((resolve, reject) => { rejectPlay = reject; }); };
    page.openDemo();
    assert.equal(page.demoStatus.textContent, "");
    page.hideDemo();
    rejectPlay(new Error("play cancelled"));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.demoStatus.textContent, "");
});

test("demo video is inside a WinJS flyout with no initial media source", () => {
    const html = read("pages/home/home.html");
    const flyout = html.indexOf('id="demoFlyout"');
    assert.ok(flyout > html.indexOf("</section>"));
    assert.ok(html.indexOf('id="demoVideo"') > flyout);
    assert.match(html.slice(flyout), /data-win-control="WinJS.UI.Flyout"/);
    assert.match(html, /preload="none"/);
    assert.doesNotMatch(html, /<source\b|<video[^>]*\bsrc=/);
    assert.match(html, />Demo 示范<\/button>/);
});

test("home previews edits, saves only on submit, rejects errors, and reloads the saved format", () => {
    const values = {};
    const context = load(values);
    const page = home(context);
    assert.equal(page.input.value, context.ScreenshotFileNames.defaultTemplate);
    page.input.value = "Custom_{year}";
    page.input.events.input();
    assert.match(page.preview.textContent, /Custom_\d{4}\.png/);
    assert.match(page.status.textContent, /Unsaved/);
    assert.equal(values[settingName], undefined);
    page.submit();
    assert.equal(values[settingName], "Custom_{year}");
    assert.match(page.status.textContent, /Saved/);
    page.input.value = "{invalid}";
    page.input.events.input();
    page.submit();
    assert.equal(page.input.attributes["aria-invalid"], "true");
    assert.equal(page.status.attributes.role, "alert");
    assert.equal(values[settingName], "Custom_{year}");
    assert.equal(home(load(values)).input.value, "Custom_{year}");
});

test("home previews and saves the radio choice with the filename, then restores it", () => {
    const values = {};
    const page = home(load(values));
    assert.equal(page.radios.find(radio => radio.checked).value, "png");
    for (const format of ["jpg", "bmp", "png"]) {
        page.selectFormat(format);
        assert.ok(page.preview.textContent.endsWith("." + format));
        assert.match(page.status.textContent, /Unsaved/);
        page.submit();
        assert.equal(values[imageFormatSettingName], format);
        assert.equal(home(load(values)).radios.find(radio => radio.checked).value, format);
    }
});

test("home reports a settings write failure instead of claiming success", () => {
    const values = {};
    Object.defineProperty(values, settingName, { set() { throw new Error("write failed"); } });
    const page = home(load(values));
    page.submit();
    assert.match(page.status.textContent, /Could not save settings/);
    assert.equal(page.status.attributes.role, "alert");
});

class WinPromise extends Promise {
    done(ok, fail) { this.then(ok, fail).catch(error => { throw error; }); }
}

for (const imageFormat of ["png", "jpg", "bmp"]) {
for (const stage of ["success", "decodeFailure", "encodeFailure", "flushFailure"]) {
    test("share encodes " + imageFormat + ": " + stage, async () => {
        const context = load({ [settingName]: "Custom_{year}_{month}_{second}", [imageFormatSettingName]: imageFormat });
        const events = [], handlers = {};
        const encoding = [];
        let actualName, resolveFlush;
        const flush = new WinPromise(resolve => { resolveFlush = resolve; });
        const input = { close() { events.push("input.close"); } };
        const output = { flushAsync() { encoding.push("file.flush"); return flush; }, close() { events.push("output.close"); } };
        Object.assign(context.Windows.Storage, {
            CreationCollisionOption: { openIfExists: "open", generateUniqueName: "unique" },
            FileAccessMode: { readWrite: "rw" },
            KnownFolders: { picturesLibrary: { createFolderAsync(name) {
                assert.equal(name, "Monsieur Verite");
                return WinPromise.resolve({ createFileAsync(fileName, collisionOption) {
                    actualName = fileName;
                    assert.equal(collisionOption, "unique");
                    return WinPromise.resolve({ openAsync() { return WinPromise.resolve(output); } });
                } });
            } } }
        });
        const expectedAlpha = imageFormat === "png" ? "straight" : "ignore";
        const pixelBytes = [0, 0, 255, 255];
        context.Windows.Graphics = { Imaging: {
            BitmapPixelFormat: { bgra8: "bgra8" }, BitmapAlphaMode: { straight: "straight", ignore: "ignore" },
            BitmapTransform: function () {}, ExifOrientationMode: { respectExifOrientation: "respect" },
            ColorManagementMode: { colorManageToSRgb: "srgb" },
            BitmapDecoder: { createAsync(stream) {
                assert.equal(stream, input);
                encoding.push("decode");
                if (stage === "decodeFailure") return WinPromise.reject(new Error("decode failed"));
                return WinPromise.resolve({
                    orientedPixelWidth: 1, orientedPixelHeight: 1, dpiX: 96, dpiY: 96,
                    getPixelDataAsync(pixelFormat, alpha, transform, orientation, colorMode) {
                        assert.equal(pixelFormat, "bgra8");
                        assert.equal(alpha, expectedAlpha);
                        assert.equal(orientation, "respect");
                        assert.equal(colorMode, "srgb");
                        return WinPromise.resolve({ detachPixelData() { return pixelBytes; } });
                    }
                });
            } },
            BitmapEncoder: {
                pngEncoderId: "encoder-png", jpegEncoderId: "encoder-jpg", bmpEncoderId: "encoder-bmp",
                createAsync(encoderId, stream) {
                    assert.equal(encoderId, "encoder-" + imageFormat);
                    assert.equal(stream, output);
                    encoding.push("encode");
                    return WinPromise.resolve({
                        setPixelData(pixelFormat, alpha, width, height, dpiX, dpiY, pixels) {
                            assert.deepEqual([pixelFormat, alpha, width, height, dpiX, dpiY], ["bgra8", expectedAlpha, 1, 1, 96, 96]);
                            assert.equal(pixels, pixelBytes);
                            encoding.push("pixels");
                        },
                        flushAsync() {
                            encoding.push("encoder.flush");
                            return stage === "encodeFailure" ? WinPromise.reject(new Error("encode failed")) : WinPromise.resolve();
                        }
                    });
                }
            }
        } };
        context.Windows.ApplicationModel = {
            Activation: { ActivationKind: { shareTarget: "share" } },
            DataTransfer: { StandardDataFormats: { bitmap: "bitmap" } }
        };
        // A disabled notifier must never prevent the result report.
        context.Windows.UI = { Notifications: {
            NotificationSetting: { enabled: 0 },
            ToastNotificationManager: { createToastNotifier() { return { setting: 1 }; } }
        } };
        context.WinJS.UI = { processAll() {} };
        context.WinJS.Application = {
            addEventListener(name, handler) { handlers[name] = handler; },
            queueEvent(event) { handlers[event.type](); }, start() {}
        };
        vm.runInContext(read("js/share.js"), context);
        handlers.activated({ detail: { kind: "share", shareOperation: {
            data: { contains() { return true; }, getBitmapAsync() {
                return WinPromise.resolve({ openReadAsync() { return WinPromise.resolve(input); } });
            } },
            reportCompleted() { events.push("completed"); },
            reportError() { events.push("error"); }
        } }, setPromise() {} });
        await new Promise(resolve => setImmediate(resolve));
        if (stage === "decodeFailure") {
            assert.equal(actualName, undefined);
            assert.deepEqual(events, ["input.close", "error"]);
            return;
        }
        assert.match(actualName, new RegExp("^Custom_\\d{4}_\\d{2}_\\d{2}\\." + imageFormat + "$"));
        if (stage === "encodeFailure") {
            assert.deepEqual(events, ["output.close", "input.close", "error"]);
            assert.ok(!encoding.includes("file.flush"));
            return;
        }
        assert.deepEqual(events, [], "share must remain pending until the file flush completes");
        assert.deepEqual(encoding, ["decode", "encode", "pixels", "encoder.flush", "file.flush"]);
        resolveFlush(stage !== "flushFailure");
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(events, ["output.close", "input.close", stage === "success" ? "completed" : "error"]);
    });
}
}

test("both entry pages load the shared formatter before use, and the project packages it", () => {
    const homeHtml = read("pages/home/home.html"), shareHtml = read("pages/share.html");
    assert.ok(homeHtml.indexOf('/js/filenameFormat.js') < homeHtml.indexOf('/pages/home/home.js'));
    assert.ok(shareHtml.indexOf('/js/filenameFormat.js') < shareHtml.indexOf('/js/share.js'));
    assert.ok(read("Monsieur_Verite.jsproj").includes('Content Include="js\\filenameFormat.js"'));
    assert.match(homeHtml, /Save 保存/);
    for (const imageFormat of ["png", "jpg", "bmp"]) {
        assert.ok(homeHtml.includes('type="radio" name="imageFormat" value="' + imageFormat + '"'));
    }
});
