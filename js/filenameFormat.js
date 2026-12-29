(function () {
    "use strict";

    var defaultTemplate = "Screenshot_{year}-{month}-{day}_{hour}-{minute}-{second}";
    var settingName = "screenshotFilenameTemplate";
    var imageFormatSettingName = "screenshotImageFormat";

    function validateImageFormat(imageFormat) {
        if (imageFormat !== "png" && imageFormat !== "jpg" && imageFormat !== "bmp") {
            throw new Error("Choose PNG, JPG or BMP.");
        }
    }

    function getImageFormat() {
        var saved = Windows.Storage.ApplicationData.current.localSettings.values[imageFormatSettingName];
        return saved === "jpg" || saved === "bmp" ? saved : "png";
    }

    function pad(value, width) {
        var text = String(value);
        while (text.length < width) {
            text = "0" + text;
        }
        return text;
    }

    function format(template, date, imageFormat) {
        imageFormat = imageFormat === undefined ? "png" : imageFormat;
        validateImageFormat(imageFormat);
        if (typeof template !== "string" || !template.replace(/\s/g, "")) {
            throw new Error("Enter a filename format. 请输入文件名格式。");
        }
        if (template.length > 180) {
            throw new Error("Use no more than 180 characters. 格式不能超过 180 个字符。");
        }

        var values = {
            year: pad(date.getFullYear(), 4),
            month: pad(date.getMonth() + 1, 2),
            day: pad(date.getDate(), 2),
            hour: pad(date.getHours(), 2),
            minute: pad(date.getMinutes(), 2),
            second: pad(date.getSeconds(), 2)
        };
        var name = template.replace(/\{([^{}]*)\}/g, function (match, key) {
            if (!Object.prototype.hasOwnProperty.call(values, key)) {
                throw new Error("Unknown variable 未知变量: " + match);
            }
            return values[key];
        });
        if (/[{}]/.test(name)) {
            throw new Error("Use complete {variable} placeholders. 请用完整的 {变量名} 占位符。");
        }
        if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
            throw new Error('Filenames cannot contain control characters or: \\ / : * ? " < > | 文件名不能包含控制字符或上述字符。');
        }
        if (/[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
            throw new Error("Avoid Windows reserved names and trailing spaces or periods. 请勿使用 Windows 保留名称，或以空格、句点结尾。");
        }
        if (/\.(png|jpe?g|bmp)$/i.test(name)) {
            throw new Error("Omit the image extension; it is added automatically. 无需填写图片扩展名，程序会自动添加。");
        }
        return name + "." + imageFormat;
    }

    function getTemplate() {
        var saved = Windows.Storage.ApplicationData.current.localSettings.values[settingName];
        if (typeof saved === "string") {
            try {
                format(saved, new Date());
                return saved;
            } catch (error) {
                // Older or invalid settings fall back to the original naming format.
            }
        }
        return defaultTemplate;
    }

    function saveTemplate(template, imageFormat) {
        format(template, new Date(), imageFormat);
        var values = Windows.Storage.ApplicationData.current.localSettings.values;
        values[settingName] = template;
        if (imageFormat !== undefined) {
            values[imageFormatSettingName] = imageFormat;
        }
    }

    WinJS.Namespace.define("ScreenshotFileNames", {
        defaultTemplate: defaultTemplate,
        format: format,
        getTemplate: getTemplate,
        getImageFormat: getImageFormat,
        saveTemplate: saveTemplate
    });
})();
