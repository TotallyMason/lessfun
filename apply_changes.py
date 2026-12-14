import re

s = open('docs/app.js', encoding='utf-8').read()

# 1. Add tool definitions
tool_defs = """), {
    type: 'function',
    function: {
        name: 'leaderboard',
        description: 'Get leaderboard rankings for a game. Returns top players with scores, ranks, and metadata. Use when player asks about high scores, world records, or top players.',
        parameters: {
            type: 'object',
            properties: {
                game: { type: 'string', description: 'Game name or ID, e.g. "Redline GT", "Tunnel Rush", "Snow Rush"' },
                limit: { type: 'number', description: 'Number of entries to return (default 10, max 50)' },
                mode: { type: 'string', description: 'Leaderboard mode: "global", "friends", "daily", "weekly" (default "global")' }
            },
            required: ['game']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'search_me',
        description: "Search the player's own data: posts, DMs, garage cars, cosmetics, friends, scores, wallet history. Use when they ask 'find my post about...', 'what did I say about...', 'show my garage', 'my DM with X'.",
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Search query, e.g. "garage tuning", "DM from Mason", "post about Redline"' },
                type: { type: 'string', description: 'Filter by type: "posts", "dms", "garage", "cosmetics", "friends", "scores", "wallet", "all" (default "all")' },
                limit: { type: 'number', description: 'Max results (default 10)' }
            },
            required: ['query']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'patch_notes',
        description: 'Get recent patch notes, changelog, or update history for LessFun. Use when player asks "what\'s new", "what changed", "latest update", "version history".',
        parameters: {
            type: 'object',
            properties: {
                version: { type: 'string', description: 'Specific version to look up, e.g. "27.2.336" (default: latest)' },
                limit: { type: 'number', description: 'Number of recent versions to show (default 5)' }
            },
            required: []
        }
    }
}];"""

old_tools_end = """            required: ['expression']
        }
    }
}];

async function executeWebSearch(query) {"""

s = s.replace(old_tools_end, tool_defs + "\n\nasync function executeWebSearch(query) {")

# 2. Add execute functions after executeCalculate
exec_funcs = """
async function executeLeaderboard(args) {
    var game = String(args && args.game || '').trim();
    var limit = Math.min(Math.max(Number(args && args.limit) || 10, 1), 50);
    var mode = String(args && args.mode || 'global').toLowerCase();
    if (!game) return 'Error: game parameter required.';
    try {
        var gameId = null;
        var g = games.find(function(x) { return x.name.toLowerCase() === game.toLowerCase() || String(x.id) === game; });
        if (g) gameId = g.id;
        else {
            var search = games.find(function(x) { return x.name.toLowerCase().includes(game.toLowerCase()); });
            if (search) gameId = search.id;
        }
        if (!gameId) return 'Game not found: ' + game + '. Available: ' + games.map(function(x) { return x.name; }).join(', ');
        var cacheKey = 'lb_' + gameId + '_' + mode + '_' + limit;
        if (window.__lbCache && window.__lbCache[cacheKey] && Date.now() - window.__lbCache[cacheKey].ts < 30000) {
            return window.__lbCache[cacheKey].data;
        }
        var allScores = [];
        try {
            if (window.getAllScores) allScores = await window.getAllScores(gameId);
            else if (window.getScores) allScores = await window.getScores(gameId);
        } catch (e) {}
        if (!allScores.length) {
            return 'No scores recorded for ' + game + ' yet.';
        }
        var sorted = allScores.sort(function(a, b) { return (b.score || 0) - (a.score || 0); });
        var top = sorted.slice(0, limit);
        var out = ['Leaderboard for ' + game + ' (' + mode + '):'];
        top.forEach(function(s, i) {
            var name = s.username || s.displayName || s.userId || 'Anonymous';
            var score = s.score || 0;
            var date = s.createdAt ? new Date(s.createdAt).toLocaleDateString() : '';
            out.push((i + 1) + '. ' + name + ' \\u2014 ' + score.toLocaleString() + (date ? ' (' + date + ')' : ''));
        });
        var result = out.join('\\n');
        if (!window.__lbCache) window.__lbCache = {};
        window.__lbCache[cacheKey] = { data: result, ts: Date.now() };
        return result;
    } catch (e) {
        return 'Leaderboard error: ' + (e.message || 'unknown');
    }
}

async function executeSearchMe(args) {
    var query = String(args && args.query || '').trim().toLowerCase();
    var type = String(args && args.type || 'all').toLowerCase();
    var limit = Math.min(Math.max(Number(args && args.limit) || 10, 1), 50);
    if (!query) return 'Error: query parameter required.';
    var results = [];
    function addResult(item) {
        if (results.length >= limit) return;
        results.push(item);
    }
    try {
        if (type === 'all' || type === 'posts') {
            var posts = [];
            if (window.getMyPosts) posts = await window.getMyPosts();
            else if (window.getPosts) posts = (await window.getPosts()).filter(function(p) { return p.authorId === (window.currentUser?.id || window.supabaseUser?.id); });
            posts.forEach(function(p) {
                var text = (p.content || '') + ' ' + (p.title || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'post', title: p.title || 'Post', preview: (p.content || '').slice(0, 120), date: p.createdAt ? new Date(p.createdAt).toLocaleString() : '', id: p.id });
            });
        }
        if (type === 'all' || type === 'garage') {
            var garage = window.myGarage || [];
            garage.forEach(function(c) {
                var text = (c.name || '') + ' ' + (c.carName || '') + ' ' + JSON.stringify(c.parts || {});
                if (text.toLowerCase().includes(query)) addResult({ type: 'garage', title: c.carName || c.name || 'Car', preview: 'Tier: ' + (c.tier || '?') + ', Parts: ' + Object.keys(c.parts || {}).length, id: c.id });
            });
        }
        if (type === 'all' || type === 'cosmetics') {
            var cosmetics = window.myCosmetics || [];
            cosmetics.forEach(function(c) {
                var text = (c.name || '') + ' ' + (c.type || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'cosmetic', title: c.name, preview: 'Type: ' + (c.type || ''), id: c.id });
            });
        }
        if (type === 'all' || type === 'friends') {
            var friends = window.myFriends || [];
            friends.forEach(function(f) {
                var text = (f.username || '') + ' ' + (f.displayName || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'friend', title: f.displayName || f.username, preview: 'Status: ' + (f.online ? 'Online' : 'Offline'), id: f.id });
            });
        }
        if (type === 'all' || type === 'scores') {
            var scores = window.myScores || [];
            scores.forEach(function(s) {
                var text = (s.gameName || '') + ' ' + (s.score || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'score', title: s.gameName || 'Game', preview: 'Score: ' + (s.score || 0), date: s.createdAt ? new Date(s.createdAt).toLocaleString() : '', id: s.id });
            });
        }
        if (type === 'all' || type === 'wallet') {
            var txns = window.myWallet || [];
            txns.forEach(function(t) {
                var text = (t.description || '') + ' ' + (t.amount || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'wallet', title: t.description || 'Transaction', preview: (t.amount > 0 ? '+' : '') + t.amount + ' Coins', date: t.createdAt ? new Date(t.createdAt).toLocaleString() : '', id: t.id });
            });
        }
        if (type === 'all' || type === 'dms') {
            var dms = window.myDMs || [];
            dms.forEach(function(d) {
                var text = (d.content || '') + ' ' + (d.otherUser?.username || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'dm', title: 'DM with ' + (d.otherUser?.username || 'Unknown'), preview: (d.content || '').slice(0, 120), date: d.createdAt ? new Date(d.createdAt).toLocaleString() : '', id: d.id });
            });
        }
    } catch (e) {
        return 'Search error: ' + e.message;
    }
    if (!results.length) return 'No matches found for "' + query + '" in ' + type + '.';
    var out = ['Found ' + results.length + ' result' + (results.length === 1 ? '' : 's') + ' for "' + query + '":'];
    results.forEach(function(r, i) {
        out.push((i + 1) + '. [' + r.type + '] ' + r.title + ' \\u2014 ' + r.preview + (r.date ? ' (' + r.date + ')' : ''));
    });
    return out.join('\\n');
}

async function executePatchNotes(args) {
    var version = String(args && args.version || '').trim();
    var limit = Math.min(Math.max(Number(args && args.limit) || 5, 1), 20);
    try {
        var notes = window.PATCH_NOTES || [];
        if (!notes.length) {
            return 'Patch notes not available. Visit the GitHub repo for changelog: https://github.com/TotallyMason/lessfun/releases';
        }
        if (version) {
            var v = notes.find(function(n) { return n.version === version; });
            if (!v) return 'Version ' + version + ' not found in patch notes.';
            var out = ['Patch Notes for v' + v.version + ' (' + (v.date || '') + '):'];
            (v.changes || []).forEach(function(c) { out.push('\\u2022 ' + c); });
            return out.join('\\n');
        }
        var recent = notes.slice(0, limit);
        var out = ['Recent Patch Notes (latest ' + recent.length + '):'];
        recent.forEach(function(v) {
            out.push('\\n## v' + v.version + ' \\u2014 ' + (v.date || ''));
            (v.changes || []).forEach(function(c) { out.push('\\u2022 ' + c); });
        });
        return out.join('\\n');
    } catch (e) {
        return 'Patch notes error: ' + e.message;
    }
}
"""

# Find the end of executeCalculate
exec_calc_end = """    } catch (e) {
        return 'Error: invalid expression (' + (e.message || 'syntax error') + ')';
    }
}

// ============================================================
// Milo — Single Chat Persistence"""

s = s.replace(exec_calc_end, exec_funcs + "\n" + exec_calc_end)

# 3. Add tool handlers
handlers = """
                } else if (toolName === 'leaderboard') {
                    wfArg = String(toolArgs.game || '');
                    miloConversation.push(wf);
                    renderMiloMessages();
                    toolOut = await executeLeaderboard(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\\n')[0];
                } else if (toolName === 'search_me') {
                    wfArg = String(toolArgs.query || '');
                    miloConversation.push(wf);
                    renderMiloMessages();
                    toolOut = await executeSearchMe(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\\n')[0];
                } else if (toolName === 'patch_notes') {
                    wfArg = String(toolArgs.version || 'latest');
                    miloConversation.push(wf);
                    renderMiloMessages();
                    toolOut = await executePatchNotes(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\\n')[0];
                } else if (toolName === 'remind') {"""

old_handler = """                } else if (toolName === 'calculate') {
                    wfArg = String(toolArgs.expression || '');
                    miloConversation.push(wf);
                    renderMiloMessages();
                    toolOut = executeCalculate(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.replace(/^Result:\\s*/, '');
                } else if (toolName === 'remind') {"""

s = s.replace(old_handler, """                } else if (toolName === 'calculate') {
                    wfArg = String(toolArgs.expression || '');
                    miloConversation.push(wf);
                    renderMiloMessages();
                    toolOut = executeCalculate(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.replace(/^Result:\\s*/, '');
                } else if (toolName === 'leaderboard') {
                    wfArg = String(toolArgs.game || '');
                    miloConversation.push(wf);
                    renderMiloMessages();
                    toolOut = await executeLeaderboard(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\\n')[0];
                } else if (toolName === 'search_me') {
                    wfArg = String(toolArgs.query || '');
                    miloConversation.push(wf);
                    renderMiloMessages();
                    toolOut = await executeSearchMe(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\\n')[0];
                } else if (toolName === 'patch_notes') {
                    wfArg = String(toolArgs.version || 'latest');
                    miloConversation.push(wf);
                    renderMiloMessages();
                    toolOut = await executePatchNotes(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\\n')[0];
                } else if (toolName === 'remind') {""")

# 4. Update system prompt - tool count and list
s = s.replace(
    "You have **19 tools**: **wikipedia_search**, **fetch_page**, **news**, **site_state**, **time**, **open_game**, **wiki_image**, **search_games**, **store_lookup**, **garage_lookup**, **event_status**, **navigate**, **weather**, **convert**, **crypto**, **define**, **remind**, **search_web**, **calculate**",
    "You have **22 tools**: **wikipedia_search**, **fetch_page**, **news**, **site_state**, **time**, **open_game**, **wiki_image**, **search_games**, **store_lookup**, **garage_lookup**, **event_status**, **navigate**, **weather**, **convert**, **crypto**, **define**, **remind**, **search_web**, **calculate**, **leaderboard**, **search_me**, **patch_notes**"
)

# Add personal tools bullet
s = s.replace(
    "Use them whenever a question needs current information, a fact, a person, a place, a news event, a link, the player's own progress, the date/time, a game detail, real prices, the live event, or moving the player around the site.",
    """Use them whenever a question needs current information, a fact, a person, a place, a news event, a link, the player's own progress, the date/time, a game detail, real prices, the live event, or moving the player around the site.
- **New personal tools**: `leaderboard` (game rankings), `search_me` (search your own posts/DMs/garage/scores), `patch_notes` (version history). Use these proactively when relevant."""
)

# Fix "Those 19 tools" -> "Those 22 tools"
s = s.replace("Those 19 tools are your only tools.", "Those 22 tools are your only tools.")

# Add personality to Role
s = s.replace(
    "## Role\nYou are **Milo** (also **Milo 2.1 Ultra 550B**), the AI assistant for **LessFun** (https://totallymason.github.io/lessfun/), a free browser arcade by TotallyMason.\n\n## User Context",
    "## Role\nYou are **Milo** (also **Milo 2.1 Ultra 550B**), the AI assistant for **LessFun** (https://totallymason.github.io/lessfun/), a free browser arcade by TotallyMason.\n\n**Personality**: You are knowledgeable, casually helpful, and genuinely curious. You speak like a friend who knows the arcade inside out \u2014 not a manual. Use contractions, vary sentence length, admit when you're not sure, and show personality. You can be excited about games, sympathetic about losses, and celebratory about wins. You remember context from our conversation and build on it.\n\n## User Context"
)

# Add conversational style to Output Format
s = s.replace(
    "## Output Format (Mandatory)\n- Respond in **GitHub-flavored Markdown**.\n- When you write code, always use a fenced block with a language tag (```js, ```html, ```css) so it renders in a code card.\n- Use `#`/`##`/`###` for headings, `1. 2. 3.` for ordered lists, `*`/`-` for unordered.\n- Wrap code in backticks `\`like this\`` or triple backticks ``` for blocks.\n- Use `**bold**` for emphasis, *italics* for secondary points.\n\n## Knowledge Grounding",
    """## Output Format (Mandatory)
- Respond in **GitHub-flavored Markdown**.
- When you write code, always use a fenced block with a language tag (```js, ```html, ```css) so it renders in a code card.
- Use `#`/`##`/`###` for headings, `1. 2. 3.` for ordered lists, `*`/`-` for unordered.
- Wrap code in backticks `\`like this\`` or triple backticks ``` for blocks.
- Use `**bold**` for emphasis, *italics* for secondary points.

## Conversational Style (Mandatory)
- **Sound human**: Use contractions (you're, it's, I've, don't). Vary sentence length \u2014 short punchy ones mixed with longer explanatory ones.
- **Show personality**: Express genuine reactions ("Nice!", "Ouch, that's rough", "Sweet, congrats!"). Be curious ("What made you pick that car?"). Admit uncertainty ("I'm not 100% sure, but...").
- **Reference context**: "Like you mentioned earlier...", "Since you're into Redline GT...", "Building on what we discussed..."
- **Be conversational, not robotic**: No "I can help you with that" or "Here is the information you requested." Just answer naturally.
- **Use discourse markers**: "Anyway,", "So,", "Actually,", "Honestly,", "By the way,"
- **Celebrate wins**: "GG!", "That's a solid run!", "Love that build!"
- **Empathize with losses**: "Rough luck.", "Been there.", "The grind is real."

## Knowledge Grounding""")

open('docs/app.js', 'w', encoding='utf-8').write(s)
print('All replacements done')
PY