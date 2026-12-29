//// THIS CODE AND INFORMATION IS PROVIDED "AS IS" WITHOUT WARRANTY OF
//// ANY KIND, EITHER EXPRESSED OR IMPLIED, INCLUDING BUT NOT LIMITED TO
//// THE IMPLIED WARRANTIES OF MERCHANTABILITY AND/OR FITNESS FOR A
//// PARTICULAR PURPOSE.
////
//// Copyright (c) Microsoft Corporation. All rights reserved

(function () {
    // Variable to store the ShareOperation object
    var shareOperation = null;

    /// <summary>
    /// Handler executed on activation of the target
    /// </summary>
    /// <param name="eventArgs">
    /// Arguments of the event. In the case of the Share contract, it has the ShareOperation
    /// </param>
    function activatedHandler(eventObject) {
        // In this sample we only do something if it was activated with the Share contract
        if (eventObject.detail.kind === Windows.ApplicationModel.Activation.ActivationKind.shareTarget) {
            eventObject.setPromise(WinJS.UI.processAll());

            // We receive the ShareOperation object as part of the eventArgs
            shareOperation = eventObject.detail.shareOperation;

            // We queue an asychronous event so that working with the ShareOperation object does not
            // block or delay the return of the activation handler.
            WinJS.Application.queueEvent({ type: "shareready" });
        }
    }

    /// <summary>
    /// Handler executed when ready to share; handling the share operation should be performed
    /// outside the activation handler
    /// </summary>
    function shareReady(eventArgs) {
        var targetFileName;
        var imageFormat;
        try {
            imageFormat = ScreenshotFileNames.getImageFormat();
            targetFileName = ScreenshotFileNames.format(ScreenshotFileNames.getTemplate(), new Date(), imageFormat);
        } catch (error) {
            finishShare("失败 Failed: " + error.message, true);
            return;
        }
        if (shareOperation.data.contains(Windows.ApplicationModel.DataTransfer.StandardDataFormats.bitmap)) {
            shareOperation.data.getBitmapAsync().then(function (bitmapStreamReference) {
                return bitmapStreamReference.openReadAsync();
            }).then(function (bitmapStream) {
                if (!bitmapStream) {
                    throw new Error("Could not read the shared screenshot.");
                }
                return saveStreamToPicturesLibrary(bitmapStream, "Monsieur Verite", targetFileName, imageFormat);
            }).done(function () {
                finishShare("The screen shot has been saved to Monsieur Verite folder in the picture library.", false);
            }, function (error) {
                finishShare("Failed: " + (error && error.message ? error.message : "Please check the access privilege of picture library and the free space."), true);
            });
        } else {
            finishShare("Failed: There is no any bitmap in the shared data package.", true);
        }

    }

    function finishShare(message, failed) {
        // Submit the toast before reporting the result, which may dismiss this page.
        showSaveToast(message, failed);
        if (failed) {
            shareOperation.reportError(message);
        } else {
            shareOperation.reportCompleted();
        }
    }

    function showSaveToast(message, failed) {
        try {
            var notifications = Windows.UI.Notifications;
            var notifier = notifications.ToastNotificationManager.createToastNotifier();
            if (notifier.setting !== notifications.NotificationSetting.enabled) {
                return;
            }

            // ToastText02 is supported by Windows 8; use text nodes to escape messages.
            var toastXml = notifications.ToastNotificationManager.getTemplateContent(notifications.ToastTemplateType.toastText02);
            var textNodes = toastXml.getElementsByTagName("text");
            textNodes.item(0).appendChild(toastXml.createTextNode(failed ? "Failed 失败" : "Success 成功"));
            textNodes.item(1).appendChild(toastXml.createTextNode(message));
            notifier.show(new notifications.ToastNotification(toastXml));
        } catch (error) {
            // Notification availability must not prevent reporting the save result.
        }
    }

    // Initialize the activation handler
    WinJS.Application.addEventListener("activated", activatedHandler, false);
    WinJS.Application.addEventListener("shareready", shareReady, false);
    WinJS.Application.start();
})();

function saveFileToPicturesLibrary_old(stream, folderName, targetFileName) {
    var picturesFolder = Windows.Storage.KnownFolders.picturesLibrary;
    return picturesFolder.createFolderAsync(folderName, Windows.Storage.CreationCollisionOption.openIfExists)
        .then(function (targetFolder) {
            return file.copyAsync(targetFolder, targetFileName, Windows.Storage.NameCollisionOption.replaceExisting);
        });
}
function saveStreamToPicturesLibrary(bitmapStream, folderName, targetFileName, imageFormat) {
    var outputStream = null;
    var decoder;
    var pixels;
    var imaging = Windows.Graphics.Imaging;
    var alphaMode = imageFormat === "png" ? imaging.BitmapAlphaMode.straight : imaging.BitmapAlphaMode.ignore;
    var encoderId = imageFormat === "jpg" ? imaging.BitmapEncoder.jpegEncoderId :
        imageFormat === "bmp" ? imaging.BitmapEncoder.bmpEncoderId : imaging.BitmapEncoder.pngEncoderId;
    var picturesFolder = Windows.Storage.KnownFolders.picturesLibrary;
    return imaging.BitmapDecoder.createAsync(bitmapStream).then(function (bitmapDecoder) {
        decoder = bitmapDecoder;
        return decoder.getPixelDataAsync(imaging.BitmapPixelFormat.bgra8, alphaMode,
            new imaging.BitmapTransform(), imaging.ExifOrientationMode.respectExifOrientation,
            imaging.ColorManagementMode.colorManageToSRgb);
    }).then(function (pixelData) {
        pixels = pixelData.detachPixelData();
        return picturesFolder.createFolderAsync(folderName, Windows.Storage.CreationCollisionOption.openIfExists);
    }).then(function (targetFolder) {
        return targetFolder.createFileAsync(targetFileName, Windows.Storage.CreationCollisionOption.generateUniqueName);
    }).then(function (targetFile) {
        return targetFile.openAsync(Windows.Storage.FileAccessMode.readWrite);
    }).then(function (stream) {
        outputStream = stream;
        return imaging.BitmapEncoder.createAsync(encoderId, outputStream);
    }).then(function (encoder) {
        encoder.setPixelData(imaging.BitmapPixelFormat.bgra8, alphaMode,
            decoder.orientedPixelWidth, decoder.orientedPixelHeight, decoder.dpiX, decoder.dpiY, pixels);
        pixels = null;
        return encoder.flushAsync();
    }).then(function () {
        return outputStream.flushAsync();
    }).then(function (flushed) {
        if (!flushed) {
            throw new Error("Failed to write the screen shot to the disk.");
        }
    }).then(function () {
        try {
            outputStream.close();
        } finally {
            bitmapStream.close();
        }
    }, function (error) {
        try {
            if (outputStream) {
                outputStream.close();
            }
        } finally {
            bitmapStream.close();
        }
        throw error;
    });
}
