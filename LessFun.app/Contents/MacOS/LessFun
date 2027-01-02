#!/usr/bin/python3
import http.server
import os
import sys
import threading
import urllib.parse
from pathlib import Path

from PyQt6.QtCore import QCoreApplication, QUrl
from PyQt6.QtGui import QColor, QDesktopServices
from PyQt6.QtWebEngineCore import QWebEnginePage, QWebEngineSettings
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWidgets import QApplication, QMainWindow, QMessageBox


class LessFunHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".wasm": "application/wasm",
        ".webmanifest": "application/manifest+json; charset=utf-8",
    }

    def translate_path(self, path):
        path = urllib.parse.urlsplit(path).path
        if path == "/lessfun":
            path = "/"
        elif path.startswith("/lessfun/"):
            path = path[len("/lessfun"):]
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, format, *args):
        pass


class LessFunServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):
            return
        super().handle_error(request, client_address)


def find_docs():
    env_docs = os.environ.get("LESSFUN_DOCS")
    candidates = []
    if env_docs:
        candidates.append(Path(env_docs).expanduser())
    here = Path(__file__).resolve()
    for parent in [here.parent, *here.parents]:
        candidates.append(parent / "docs")
    candidates.append(Path.cwd() / "docs")
    for candidate in candidates:
        if (candidate / "index.html").is_file():
            return candidate.resolve()
    return None


def start_server(docs_dir, port_start=8765, port_tries=20):
    last_error = None
    for port in range(port_start, port_start + port_tries):
        try:
            def handler(*args, **kwargs):
                return LessFunHandler(*args, directory=str(docs_dir), **kwargs)

            server = LessFunServer(("127.0.0.1", port), handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            return server, port
        except OSError as exc:
            last_error = exc
    raise last_error or OSError("No free local port")


class LessFunPage(QWebEnginePage):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.featurePermissionRequested.connect(self._grant_feature_permission)
        if hasattr(self, "permissionRequested"):
            self.permissionRequested.connect(self._grant_permission)

    def _grant_feature_permission(self, origin, feature):
        if feature == QWebEnginePage.Feature.MouseLock:
            self.setFeaturePermission(
                origin,
                feature,
                QWebEnginePage.PermissionPolicy.PermissionGranted,
            )

    def _grant_permission(self, permission):
        if permission.permissionType() == QWebEnginePermission.PermissionType.MouseLock:
            permission.grant()

    def acceptNavigationRequest(self, url, navigation_type, is_main_frame):
        if url.scheme().lower() in ("http", "https"):
            if url.host().lower() not in ("127.0.0.1", "localhost", "::1"):
                QDesktopServices.openUrl(url)
                return False
        return super().acceptNavigationRequest(url, navigation_type, is_main_frame)


class LessFunWindow(QMainWindow):
    def __init__(self, url):
        super().__init__()
        self.setWindowTitle("LessFun")
        self.resize(1280, 800)
        self.setMinimumSize(900, 600)

        self.page = LessFunPage(self)
        self.page.setBackgroundColor(QColor("#0c0f14"))
        self.view = QWebEngineView(self)
        self.view.setPage(self.page)
        settings = self.view.settings()
        settings.setAttribute(QWebEngineSettings.WebAttribute.FullScreenSupportEnabled, True)
        settings.setAttribute(QWebEngineSettings.WebAttribute.JavascriptCanOpenWindows, True)
        settings.setAttribute(QWebEngineSettings.WebAttribute.LocalStorageEnabled, True)
        self.setCentralWidget(self.view)
        self.page.fullScreenRequested.connect(self.on_fullscreen)
        self.view.setUrl(QUrl(url))

    def on_fullscreen(self, request):
        request.accept()
        if request.toggleOn():
            self.showFullScreen()
        else:
            self.showNormal()


def main():
    QCoreApplication.setOrganizationName("TotallyMason")
    QCoreApplication.setApplicationName("LessFun")
    app = QApplication(sys.argv)
    app.setApplicationDisplayName("LessFun")

    docs_dir = find_docs()
    if docs_dir is None:
        QMessageBox.critical(
            None,
            "LessFun",
            "Could not find the LessFun docs folder.\n"
            "Keep LessFun.app in the LessFun project folder, or set LESSFUN_DOCS.",
        )
        return 1

    server, port = start_server(docs_dir)
    window = LessFunWindow(f"http://127.0.0.1:{port}/lessfun/")
    window.show()
    app.aboutToQuit.connect(server.shutdown)
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
