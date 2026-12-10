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
source change is preserved in js/Simulator.js and applied to dist/Dash.js;
index.html adds a cache-buster to that bundle and an empty #1C1C1E top bar;
css/dash.css contains the matching layout and bar styles. The dashboard's
metric speed display uses km/h (m/s × 3.6); the source is preserved in
js/simulator/Dashboard.js and applied to dist/Dash.js. Other runtime files are
unchanged from upstream.
