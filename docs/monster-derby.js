/* LessFun — Monster Truck Derby
 * 2D Matter.js physics: monster truck with realistic suspension,
 * arena combat with destructible obstacles and other trucks.
 */
(function (global) {
    'use strict';

    // Engine and world setup
    var Engine = Matter.Engine,
        Render = Matter.Render,
        Runner = Matter.Runner,
        Body = Matter.Body,
        Vertices = Matter.Vertices,
        Composite = Matter.Composite,
        Events = Matter.Events,
        Vector = Matter.Vector,
        Constraint = Matter.Constraint,
        Mouse = Matter.Mouse,
        MouseConstraint = Matter.MouseConstraint,
        World = Matter.World;

    var engine, render, truck, obstacles = [], trucks = [], lastTouch = 0;

    // Game state
    var S = {
        started: false,
        score: 0,
        health: 100,
        truck: null,
        otherTrucks: [],
        obstacles: [],
        time: 0
    };

    // Main function
    function runGame() {
        if (S.started) return;
        S.started = true;

        // Create container
        var container = document.createElement('div');
        container.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:1000;';
        document.body.appendChild(container);

        var canvas = document.createElement('canvas');
        canvas.width = 600;
        canvas.height = 400;
        container.appendChild(canvas);

        // Create Matter.js engine
        engine = Engine.create();
        engine.world.gravity.y = 0.5;

        // Create renderer
        render = Render.create({
            canvas: canvas,
            engine: engine,
            options: {
                width: 600,
                height: 400,
                background: '#1a1a1a',
                wireframes: false,
                backgroundImage: null
            }
        });
        Render.run(render);

        // Create runner
        var runner = Runner.create();
        Runner.run(runner, engine);

        // Create arena
        createArena();

        // Create player truck
        createPlayerTruck();

        // Create opponent trucks
        createOpponentTrucks();

        // Setup input
        setupInput();

        // Setup rendering
        Events.on(engine, 'afterUpdate', function() {
            if (!S.started) return;
            S.time++;
            updateGame();
        });

        // Touch controls
        container.addEventListener('touchstart', handleTouch);
        container.addEventListener('touchmove', handleTouch);
    }

    function createArena() {
        var arena = Bodies.rectangle(300, 200, 580, 360, {
            isStatic: true,
            render: { fillStyle: '#2a2a2a' }
        });
        World.add(engine.world, arena);

        // Add some obstacles
        for (var i = 0; i < 15; i++) {
            var obstacle = Bodies.rectangle(
                Math.random() * 540 + 30,
                Math.random() * 320 + 40,
                40 + Math.random() * 60,
                40 + Math.random() * 40,
                {
                    isStatic: true,
                    restitution: 0.3,
                    friction: 0.8,
                    render: { fillStyle: '#444444' }
                }
            );
            World.add(engine.world, obstacle);
            S.obstacles.push(obstacle);
        }

        // Add breakable obstacles
        for (var j = 0; j < 20; j++) {
            createBreakableObstacle(
                Math.random() * 540 + 30,
                Math.random() * 320 + 40
            );
        }
    }

    function createBreakableObstacle(x, y) {
        var parts = [];
        for (var i = 0; i < 4; i++) {
            var part = Bodies.rectangle(x + (i % 2) * 20 - 20, y + Math.floor(i / 2) * 20 - 20, 15, 15, {
                restitution: 0.2,
                friction: 0.5,
                slop: 2
            });
            World.add(engine.world, part);
            parts.push(part);
        }

        var constraint = Constraint.create({
            bodyA: parts[0],
            bodyB: parts[1],
            stiffness: 0.01,
            length: 17
        });
        World.add(engine.world, constraint);

        var constraint2 = Constraint.create({
            bodyA: parts[2],
            bodyB: parts[3],
            stiffness: 0.01,
            length: 17
        });
        World.add(engine.world, constraint2);

        var constraint3 = Constraint.create({
            bodyA: parts[0],
            bodyB: parts[2],
            stiffness: 0.01,
            length: 17
        });
        World.add(engine.world, constraint3);
    }

    function createPlayerTruck() {
        var color = '#ff6b35';

        // Chassis
        var chassis = Bodies.rectangle(300, 300, 80, 30, {
            restitution: 0.2,
            friction: 0.5,
            render: { fillStyle: color }
        });

        // Cab
        var cab = Bodies.rectangle(300, 260, 50, 25, {
            restitution: 0.2,
            friction: 0.5,
            render: { fillStyle: '#222222' }
        });

        // Wheels (4 wheels with suspension)
        var wheelPositions = [
            { x: -35, y: 310 },
            { x: 35, y: 310 },
            { x: -35, y: 340 },
            { x: 35, y: 340 }
        ];

        var wheels = [];
        var suspensions = [];

        for (var i = 0; i < 4; i++) {
            var wheel = Bodies.circle(
                300 + wheelPositions[i].x,
                wheelPositions[i].y,
                18,
                {
                    restitution: 0.3,
                    friction: 0.8,
                    render: { fillStyle: '#111111' }
                }
            );
            World.add(engine.world, wheel);
            wheels.push(wheel);

            // Suspension spring
            var spring = Constraint.create({
                bodyA: chassis,
                bodyB: wheel,
                pointA: { x: wheelPositions[i].x, y: 0 },
                pointB: { x: 0, y: 0 },
                stiffness: 0.01,
                length: 20,
                render: { visible: false }
            });
            World.add(engine.world, spring);
            suspensions.push(spring);

            // Wheel axle
            var axle = Constraint.create({
                bodyA: wheel,
                bodyB: wheel,
                pointA: { x: -Math.sqrt(18*18 - 8*8), y: 0 },
                pointB: { x: Math.sqrt(18*18 - 8*8), y: 0 },
                stiffness: 1,
                render: { visible: false }
            });
            World.add(engine.world, axle);
        }

        // Body composite
        truck = Body.create({
            parts: [chassis, cab],
            friction: 0.5,
            restitution: 0.2
        });

        Body.setAngularVelocity(truck, 0);

        S.truck = truck;
        return truck;
    }

    function createOpponentTrucks() {
        for (var i = 0; i < 3; i++) {
            var opponent = createSingleOpponentTruck(
                Math.random() * 200 + 200,
                Math.random() * 200 + 100,
                180 + i * 60
            );
            S.otherTrucks.push(opponent);
            trucks.push(opponent);
        }
    }

    function createSingleOpponentTruck(sx, sy, angle) {
        var color = '#00aaff';

        var chassis = Bodies.rectangle(sx, sy, 80, 30, {
            restitution: 0.2,
            friction: 0.5,
            render: { fillStyle: color }
        });

        var cab = Bodies.rectangle(sx, sy - 25, 50, 25, {
            restitution: 0.2,
            friction: 0.5,
            render: { fillStyle: '#333333' }
        });

        var body = Body.create({
            parts: [chassis, cab],
            friction: 0.5,
            restitution: 0.2
        });

        Body.setAngle(body, angle);

        // Wheels and suspension
        var wheelPositions = [
            { x: -35, y: 310 },
            { x: 35, y: 310 },
            { x: -35, y: 340 },
            { x: 35, y: 340 }
        ];

        for (var i = 0; i < 4; i++) {
            var wheel = Bodies.circle(
                sx + wheelPositions[i].x,
                sy + wheelPositions[i].y,
                18,
                {
                    restitution: 0.3,
                    friction: 0.8,
                    render: { fillStyle: '#111111' }
                }
            );
            World.add(engine.world, wheel);

            var spring = Constraint.create({
                bodyA: body,
                bodyB: wheel,
                pointA: { x: wheelPositions[i].x, y: 0 },
                pointB: { x: 0, y: 0 },
                stiffness: 0.01,
                length: 20,
                render: { visible: false }
            });
            World.add(engine.world, spring);
        }

        // Simple AI movement
        (function() {
            var timer = 0;
            Events.on(engine, 'afterUpdate', function() {
                timer++;
                if (timer % 60 === 0) {
                    var vx = (Math.random() - 0.5) * 4;
                    var vy = (Math.random() - 0.5) * 2;
                    Body.applyForce(body, body.position, { x: vx * 0.001, y: vy * 0.001 });
                }
            });
        })();

        return body;
    }

    function setupInput() {
        var keys = {};

        document.addEventListener('keydown', function(e) {
            keys[e.key.toLowerCase()] = true;
            if (e.key === 'a' || e.key === 'ArrowLeft') {
                Body.applyForce(truck, truck.position, { x: -0.002, y: 0 });
            }
            if (e.key === 'd' || e.key === 'ArrowRight') {
                Body.applyForce(truck, truck.position, { x: 0.002, y: 0 });
            }
            if (e.key === ' ') {
                Body.applyForce(truck, truck.position, { x: 0, y: -0.003 });
            }
        });

        document.addEventListener('keyup', function(e) {
            keys[e.key.toLowerCase()] = false;
        });

        // Touch controls
        document.addEventListener('touchstart', function(e) {
            if (!S.started) return;
            var touch = e.touches[0];
            var rect = canvas.getBoundingClientRect();
            var x = touch.clientX - rect.left;

            if (x < rect.width / 2) {
                // Left side - turn left
                Body.applyForce(truck, truck.position, { x: -0.002, y: 0 });
            } else {
                // Right side - turn right
                Body.applyForce(truck, truck.position, { x: 0.002, y: 0 });
            }
        });
    }

    function handleTouch(e) {
        var now = Date.now();
        if (now - lastTouch < 100) return;
        lastTouch = now;

        if (!S.started || !truck) return;

        var touch = e.touches[0];
        var rect = canvas.getBoundingClientRect();
        var x = touch.clientX - rect.left;

        if (x < rect.width / 2) {
            Body.applyForce(truck, truck.position, { x: -0.002, y: 0 });
        } else {
            Body.applyForce(truck, truck.position, { x: 0.002, y: 0 });
        }
    }

    function updateGame() {
        if (!S.truck) return;

        S.time++;

        // Check collisions with obstacles
        var collisionFilter = { category: 0x0001, mask: 0x0001 };

        S.otherTrucks.forEach(function(other) {
            var dist = Vector.distance(S.truck.position, other.position);
            if (dist < 100) {
                Body.applyForce(other, other.position, {
                    x: (S.truck.position.x - other.position.x) / 100 * 0.003,
                    y: (S.truck.position.y - other.position.y) / 100 * 0.003
                });
            }
        });

        // Win condition
        if (S.otherTrucks.every(function(t) { return !t; })) {
            endGame("Victory!");
        }

        // Health reduction on fall
        if (S.truck.position.y > 500) {
            S.health -= 0.1;
            if (S.health <= 0) {
                endGame("Game Over - Truck Destroyed!");
            }
        }
    }

    function endGame(message) {
        S.started = false;
        Render.dispose(render);
        Engine.clear(engine);
        Runner.stop(runner);

        var overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.8);z-index:10000;';
        overlay.innerHTML = `
            <div style="text-align:center;color:white;padding:40px 20px;background:#222;border-radius:12px;">
                <h1>${message}</h1>
                <p>Score: ${Math.floor(S.score)}</p>
                <button onclick="overlay.parentElement.remove()" style="margin-top:20px;padding:12px 24px;font-size:16px;border:none;border-radius:6px;background:#ff6b35;color:white;cursor:pointer;">Play Again</button>
            </div>
        `;
        document.body.appendChild(overlay);

        // Remove container
        var container = overlay.previousElementSibling;
        if (container) container.remove();
    }

    // Initialize
    global.MonsterDerby = {
        start: runGame,
        stop: function() {
            if (render) Render.dispose(render);
            if (engine) Engine.clear(engine);
            if (runner) Runner.stop(runner);
        }
    };

})(window);