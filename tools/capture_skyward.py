#!/usr/bin/env python3
"""
Capture a real screenshot of the Skyward game for game-23.jpg
"""
import os
import sys
import time
from pathlib import Path

# Add the tools directory to path
sys.path.insert(0, str(Path(__file__).parent))

# Enable WebGPU before QApplication
os.environ.setdefault('QTWEBENGINE_CHROMIUM_FLAGS', '')
if '--enable-unsafe-webgpu' not in os.environ['QTWEBENGINE_CHROMIUM_FLAGS']:
    os.environ['QTWEBENGINE_CHROMIUM_FLAGS'] += ' --enable-unsafe-webgpu'
os.environ.setdefault('QTWEBENGINE_REMOTE_DEBUGGING', '127.0.0.1:9223')

from PyQt6.QtCore import QSize, Qt, QUrl, QTimer
from PyQt6.QtGui import QDesktopServices, QIcon
from PyQt6.QtWidgets import QApplication
from PyQt6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile, QWebEngineSettings
from PyQt6.QtWebEngineWidgets import QWebEngineView

# Skyward game URL (local file)
SKYWARD_URL = "file://" + str(Path(__file__).parent.parent / "docs" / "skyward" / "index.html")

class ScreenshotApp:
    def __init__(self):
        self.app = QApplication.instance() or QApplication(sys.argv)
        self.app.setApplicationName("Skyward Screenshot")

        # Profile
        self.profile = QWebEngineProfile("SkywardScreenshot", self.app)
        self.profile.setHttpCacheType(QWebEngineProfile.HttpCacheType.MemoryHttpCache)

        # View
        self.view = QWebEngineView()
        self.view.resize(1920, 1080)
        self.view.setZoomFactor(1.0)

        # Page
        self.page = QWebEnginePage(self.profile, self.app)
        self.page.loadFinished.connect(self.on_load_finished)
        self.view.setPage(self.page)

        # Settings
        settings = self.page.settings()
        for attr, enabled in (
            (QWebEngineSettings.WebAttribute.JavascriptEnabled, True),
            (QWebEngineSettings.WebAttribute.JavascriptCanOpenWindows, True),
            (QWebEngineSettings.WebAttribute.LocalStorageEnabled, True),
            (QWebEngineSettings.WebAttribute.WebGLEnabled, True),
            (QWebEngineSettings.WebAttribute.FullScreenSupportEnabled, True),
            (QWebEngineSettings.WebAttribute.PlaybackRequiresUserGesture, False),
        ):
            try:
                settings.setAttribute(attr, enabled)
            except Exception:
                pass

        # Feature permission for pointer lock
        self.page.featurePermissionRequested.connect(self.on_feature_permission)

        # Load URL
        self.view.load(QUrl(SKYWARD_URL))

        # Timeout fallback
        QTimer.singleShot(30000, self.timeout)

    def on_feature_permission(self, origin, feature):
        from PyQt6.QtWebEngineCore import QWebEnginePage
        if feature == QWebEnginePage.Feature.MouseLock:
            self.page.setFeaturePermission(origin, feature, QWebEnginePage.PermissionPolicy.PermissionGrantedByUser)
        else:
            self.page.setFeaturePermission(origin, feature, QWebEnginePage.PermissionPolicy.PermissionDeniedByUser)

    def on_load_finished(self, ok):
        if ok:
            # Wait for game to initialize (3D scene, assets)
            QTimer.singleShot(5000, self.capture)

    def capture(self):
        image = self.view.grab()
        output_path = Path(__file__).parent.parent / "docs" / "game-art" / "game-23.jpg"
        # Convert QImage to JPEG
        if image.save(str(output_path), "JPG", 90):
            print(f"Saved screenshot to {output_path}")
            print(f"Size: {image.width()}x{image.height()}")
        else:
            print("Failed to save screenshot")
        self.app.quit()

    def timeout(self):
        print("Timeout - taking screenshot anyway")
        self.capture()

    def run(self):
        return self.app.exec()

if __name__ == "__main__":
    app = ScreenshotApp()
    sys.exit(app.run())