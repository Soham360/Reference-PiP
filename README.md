# Reference PiP

Pin a crop of a drawing, spec sheet, or image from Brave above a full-screen Mac app. For example, select the hole spacing on a bracket drawing, switch to Fusion, and keep the dimension in view while sketching.

## Install

You need macOS 13 or later, a current Brave release, and Xcode Command Line Tools. Install the latter with `xcode-select --install` if needed.

1. Clone or download this repository. In Brave, open `brave://extensions`, turn on **Developer mode**, and choose **Load unpacked**. Select the repository's `extension` folder.
2. Copy the ID shown on the Reference PiP card. From the repository root, run `./mac/install.sh YOUR_EXTENSION_ID`.
3. On a regular web page, click **Pin reference** in Brave's extensions menu. Drag a box over the reference. Press Escape to cancel.
4. The viewer sizes its image area to the crop and preserves that shape as you resize it. Move the panel by its title bar or resize it by its edges. Pinch with two fingers or use the slider to zoom. Click and drag the image or scroll to pan, and click **Fit** to reset. Drag another crop in Brave to replace the image in the same panel.

If the toolbar displays **ERR**, hover over the extension icon for the error. Restart Brave if it cannot find the helper after installation. Keep the extension folder in place after loading it.

## Capture and privacy

Each successful drag takes one screenshot of the visible tab. The extension crops it and sends only the crop to a local macOS helper over native messaging. The screenshot and cropped image are held in memory for capture and display. The extension has no network service, disk image storage, or persistent site permissions. The panel stays open across tab changes until you close it or quit Brave.

Pick a region directly on a regular web page. Browser settings, extension store pages, and Brave's built-in PDF viewer can restrict selection. For PDFs, use a normal web page that renders the drawing, or open a web-hosted image of the view. For local web pages or images opened with a file URL, enable **Allow access to file URLs** on the extension card. Very large or high-entropy crops may need a smaller selection.

## Verify

Run `node --test`. GitHub Actions also checks JavaScript syntax, validates the macOS files, and compiles and signs the viewer on macOS.

For a manual smoke test, pin a crop from an image on a web page. Confirm that the shaded selector is absent from the result. Switch into a full-screen app and check that the crop remains visible. Pinch in and out, check that the slider follows, and click and drag the zoomed image. Click **Fit**, then replace the image. Start another drag and press Escape or switch tabs to confirm the current crop stays in place.
