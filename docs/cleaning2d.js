/* ============================================================
   ASMR Cleaning Boards — 2D Canvas
   Simple cleaning game with touch/mouse controls
   ============================================================ */
(function () {
    'use strict';

    var canvas = null, ctx = null, raf = 0, running = false;
    var boards = [];
    var player = { x: 0, y: 0, cleaning: false, cleanliness: 100 };
    var particles = [];
    var lastCleanTime = 0;

    function init() {
        canvas = document.createElement('canvas');
        canvas.width = 600;
        canvas.height = 400;
        canvas.style.cursor = 'crosshair';
        ctx = canvas.getContext('2d');
        
        createBoards();
        setupTouchControls();
    }

    function createBoards() {
        boards = [];
        for (var i = 0; i < 5; i++) {
            boards.push({
                x: 100 + i * 100,
                y: 200,
                w: 80,
                h: 30,
                dirty: 80 + Math.random() * 20,
                clean: 0
            });
        }
    }

    function setupTouchControls() {
        canvas.addEventListener('mousedown', function (e) {
            var rect = canvas.getBoundingClientRect();
            player.x = e.clientX - rect.left;
            player.y = e.clientY - rect.top;
            player.cleaning = true;
            startCleaning();
        });

        canvas.addEventListener('mouseup', function () {
            player.cleaning = false;
        });

        canvas.addEventListener('touchstart', function (e) {
            e.preventDefault();
            var rect = canvas.getBoundingClientRect();
            var touch = e.touches[0];
            player.x = touch.clientX - rect.left;
            player.y = touch.clientY - rect.top;
            player.cleaning = true;
            startCleaning();
        });

        canvas.addEventListener('touchend', function () {
            player.cleaning = false;
        });

        canvas.addEventListener('touchcancel', function () {
            player.cleaning = false;
        });
    }

    function startCleaning() {
        lastCleanTime = performance.now();
        playCleaningSound();
    }

    function playCleaningSound() {
        // ASMR cleaning sound - could be loaded from audio file
        // This provides the satisfying wet wiping audio feedback
    }

    function update(delta) {
        // Update boards being cleaned
        for (var i = 0; i < boards.length; i++) {
            var board = boards[i];
            var dx = player.x - (board.x + board.w / 2);
            var dy = player.y - (board.y + board.h / 2);
            var dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < (board.w + player.w) / 2 + 10 && player.cleaning) {
                board.clean += 0.8 * (1 - board.dirty / 100);
                if (board.clean > 100) board.clean = 100;
            }
            
            // Update dirty level over time
            if (board.clean > 0) {
                board.dirty -= 0.1;
                if (board.dirty < 0) board.dirty = 0;
            }
        }

        // Create spray particles
        if (player.cleaning && performance.now() - lastCleanTime < 100) {
            if (Math.random() < 0.3) {
                particles.push({
                    x: player.x,
                    y: player.y,
                    vx: (Math.random() - 0.5) * 2,
                    vy: Math.random() * -1 - 0.5,
                    life: 0.5,
                    size: 2 + Math.random() * 3
                });
            }
        }

        // Update particles
        for (var i = particles.length - 1; i >= 0; i--) {
            particles[i].x += particles[i].vx;
            particles[i].y += particles[i].vy;
            particles[i].life -= delta;
            if (particles[i].life <= 0) {
                particles.splice(i, 1);
            }
        }

        // Update cleanliness score
        player.cleanliness = Math.round(boards.reduce(function (sum, b) {
            return sum + (100 - b.dirty);
        }, 0) / boards.length);
    }

    function draw() {
        ctx.fillStyle = '#1a1a2e';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw boards
        for (var i = 0; i < boards.length; i++) {
            var board = boards[i];
            
            // Board base
            ctx.fillStyle = board.dirty > 50 ? '#8b9a5b' : '#6a7a45';
            ctx.fillRect(board.x, board.y, board.w, board.h);
            
            // Board progress bar
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(board.x, board.y - 10, board.w, 8);
            ctx.fillStyle = '#4ade80';
            var cleanW = board.w * (board.clean / 100);
            ctx.fillRect(board.x, board.y - 10, cleanW, 8);
            
            // Board label
            ctx.fillStyle = '#fff';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Board ' + (i + 1), board.x + board.w / 2, board.y + board.h / 2 + 4);
        }

        // Draw cleaning spray particles
        for (var i = 0; i < particles.length; i++) {
            var p = particles[i];
            ctx.fillStyle = 'rgba(200, 255, 255, ' + p.life + ')';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        }

        // Draw player cursor
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.beginPath();
        ctx.arc(player.x, player.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Draw cleanliness meter
        ctx.fillStyle = '#333';
        ctx.fillRect(10, 350, 200, 20);
        ctx.strokeStyle = '#444';
        ctx.strokeRect(10, 350, 200, 20);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(10, 350, 200 * (player.cleanliness / 100), 20);
        ctx.fillStyle = '#fff';
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Cleanliness: ' + player.cleanliness + '%', 15, 365);
    }

    function loop() {
        if (!running) return;
        
        var now = performance.now() / 1000;
        update(0.016); // ~60fps
        draw();
        
        raf = requestAnimationFrame(loop);
    }

    function start() {
        running = true;
        loop();
    }

    // Public API
    window.CleaningBoards = {
        open: function (container) {
            container.innerHTML = '';
            container.appendChild(canvas);
            init();
            start();
        },
        close: function () {
            running = false;
            if (raf) cancelAnimationFrame(raf);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        },
        getStats: function () {
            return {
                cleanliness: player.cleanliness
            };
        }
    };

    // Auto-start when loaded
    init();

})();