(function () {
    "use strict";
    var app = WinJS.Application;
    app.onsettings = function (e) {
        e.detail.applicationcommands = { "about": { title: "关于 About", href: "/pages/about.html" } };
        WinJS.UI.SettingsFlyout.populateSettings(e);
    };
    WinJS.UI.Pages.define("/pages/home/home.html", {
        ready: function (element, options) {
            var form = element.querySelector(".filenameSettings");
            var input = element.querySelector("#filenameTemplate");
            var preview = element.querySelector("#filenamePreview");
            var status = element.querySelector("#filenameStatus");
            var imageFormats = element.querySelectorAll('input[name="imageFormat"]');
            var demoButton = element.querySelector("#showDemo");
            var demoFlyoutElement = element.querySelector("#demoFlyout");
            var demoFlyout = demoFlyoutElement.winControl;
            var demoVideo = element.querySelector("#demoVideo");
            var demoStatus = element.querySelector("#demoStatus");
            var demoOpen = false;

            function demoPlaybackFailed() {
                if (demoOpen) {
                    demoStatus.textContent = "Could not play automatically. Use the play button or read the instructions. 无法自动播放，请点击播放按钮或阅读使用说明。";
                }
            }

            function openDemo() {
                demoFlyout.show(demoButton, "auto");
            }

            function prepareDemo() {
                demoOpen = true;
                demoStatus.textContent = "";
                // No media source is attached until the user opens the flyout.
                demoVideo.src = "/images/howtouse-h264.mp4";
            }

            function playDemo() {
                try {
                    var playing = demoVideo.play();
                    // IE10 returns no promise; newer hosts may reject autoplay.
                    if (playing && typeof playing.then === "function") {
                        playing.then(null, demoPlaybackFailed);
                    }
                } catch (error) {
                    demoPlaybackFailed();
                }
            }

            function releaseDemo() {
                demoOpen = false;
                demoVideo.pause();
                demoVideo.removeAttribute("src");
                demoVideo.load();
            }

            demoButton.addEventListener("click", openDemo, false);
            demoFlyoutElement.addEventListener("beforeshow", prepareDemo, false);
            demoFlyoutElement.addEventListener("aftershow", playDemo, false);
            demoFlyoutElement.addEventListener("beforehide", releaseDemo, false);
            demoVideo.addEventListener("error", demoPlaybackFailed, false);
            this._disposeDemo = function () {
                demoButton.removeEventListener("click", openDemo, false);
                demoFlyoutElement.removeEventListener("beforeshow", prepareDemo, false);
                demoFlyoutElement.removeEventListener("aftershow", playDemo, false);
                demoFlyoutElement.removeEventListener("beforehide", releaseDemo, false);
                demoVideo.removeEventListener("error", demoPlaybackFailed, false);
                releaseDemo();
                demoFlyout.hide();
            };

            function selectedImageFormat() {
                for (var i = 0; i < imageFormats.length; i++) {
                    if (imageFormats[i].checked) {
                        return imageFormats[i].value;
                    }
                }
                return "png";
            }

            function setStatus(message, failed) {
                status.textContent = message;
                status.className = failed ? "filenameError" : "";
                status.setAttribute("role", failed ? "alert" : "status");
            }

            function updatePreview() {
                try {
                    preview.textContent = "Preview: " + ScreenshotFileNames.format(input.value, new Date(), selectedImageFormat());
                    input.setAttribute("aria-invalid", "false");
                    return true;
                } catch (error) {
                    preview.textContent = "Preview: —";
                    input.setAttribute("aria-invalid", "true");
                    setStatus(error.message, true);
                    return false;
                }
            }

            input.value = ScreenshotFileNames.defaultTemplate;
            try {
                input.value = ScreenshotFileNames.getTemplate();
                var savedImageFormat = ScreenshotFileNames.getImageFormat();
                for (var i = 0; i < imageFormats.length; i++) {
                    imageFormats[i].checked = imageFormats[i].value === savedImageFormat;
                }
            } catch (error) {
                setStatus("无法读取设置。 Could not read settings. " + error.message, true);
            }
            updatePreview();

            function settingsChanged() {
                if (updatePreview()) {
                    setStatus("尚未保存，请点击“保存”。 Unsaved changes. Select Save to apply.", false);
                }
            }

            input.addEventListener("input", settingsChanged, false);
            for (var i = 0; i < imageFormats.length; i++) {
                imageFormats[i].addEventListener("change", settingsChanged, false);
            }

            form.addEventListener("submit", function (event) {
                event.preventDefault();
                if (!updatePreview()) {
                    return;
                }
                try {
                    ScreenshotFileNames.saveTemplate(input.value, selectedImageFormat());
                    setStatus("已保存，将用于下一次截图。 Saved. Applies to the next screenshot.", false);
                } catch (error) {
                    setStatus("保存设置失败，请重试。 Could not save settings. Please try again. " + error.message, true);
                }
            }, false);
        },
        unload: function () {
            if (this._disposeDemo) {
                this._disposeDemo();
                this._disposeDemo = null;
            }
        }
    });
})();
