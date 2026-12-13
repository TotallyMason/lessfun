# Dash attribution

Dash Self-Driving Car Simulator
Copyright (c) 2018 Matt Bradley

Upstream project: https://github.com/mattbradley/dash
Bundled upstream commit: ac944b59b25f576cf934c8ec008484ca6ff57d2e
License: MIT (see LICENSE in this directory)

LessFun bundles Dash's prebuilt runtime files and serves them in an isolated
iframe. Dash is a work-in-progress WebGL simulator with limited browser and
mobile support; see the upstream README for its compatibility notes:
https://github.com/mattbradley/dash#browser-support

The LessFun integration adds a game card and iframe shell. It also changes
the autonomous planned path to a thicker Tesla-style blue line. The matching
source change is preserved in js/Simulator.js and applied to dist/Dash.js.
Dashboard and editor speeds use km/h, defaulting to 100 km/h, with m/s kept
only as the internal simulation and saved-scenario unit. Matching source is
preserved in js/simulator/Dashboard.js, Editor.js, and
DynamicObstacleEditor.js and applied to dist/Dash.js. Other runtime files are
unchanged from upstream.
