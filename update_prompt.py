s = open('docs/app.js', encoding='utf-8').read()

# Update tool count from 25 to 26
s = s.replace(
    "You have **25 tools**: **wikipedia_search**, **fetch_page**, **news**, **site_state**, **time**, **open_game**, **wiki_image**, **search_games**, **store_lookup**, **garage_lookup**, **event_status**, **navigate**, **weather**, **convert**, **crypto**, **define**, **remind**, **search_web**, **calculate**, **leaderboard**, **search_me**, **patch_notes**, **remember**, **recall**, **make_chart**",
    "You have **26 tools**: **wikipedia_search**, **fetch_page**, **news**, **site_state**, **time**, **open_game**, **wiki_image**, **search_games**, **store_lookup**, **garage_lookup**, **event_status**, **navigate**, **weather**, **convert**, **crypto**, **define**, **remind**, **search_web**, **calculate**, **leaderboard**, **search_me**, **patch_notes**, **remember**, **recall**, **make_chart**, **set_setting**"
)

# Fix "Those 25 tools" -> "Those 26 tools"
s = s.replace("Those 25 tools are your only tools.", "Those 26 tools are your only tools.")

# Add set_setting to the settings bullet
old = """- **Chart tool**: `make_chart` (create line, bar, pie, doughnut, radar, polarArea, scatter, bubble charts). Use for data visualizations, trends, comparisons, progress tracking."""
new = """- **Chart tool**: `make_chart` (create line, bar, pie, doughnut, radar, polarArea, scatter, bubble charts). Use for data visualizations, trends, comparisons, progress tracking.
- **Settings tool**: `set_setting` (change user settings: graphics_preset, auto_graphics, render_resolution, motion_blur, reduce_motion, dynamic_shadows, crash_slow_mo, fps_counter, film_grain, sound_effects, music_volume, engine_volume, ui_sounds, speed_units, auto_save_scores, show_hints, vibration). Use when player wants to change graphics, audio, or gameplay settings."""
s = s.replace(old, new)

open('docs/app.js', 'w', encoding='utf-8').write(s)
print('System prompt updated')
PY