/* ============================================================
   ASMR Cleaning Boards — 3D (Three.js)
   First-person cleaning simulation with haptic feedback
   ============================================================ */
(function () {
    'use strict';

    var THREE = null, threeLoading = null;
    var canvas = null, renderer = null, scene = null, camera = null;
    var world = null, rag = null, cleanableBoards = [];
    var pointerLocked = false;
    var moveForward = false, moveBackward = false, moveLeft = false, moveRight = false;
    var turnLeft = false, turnRight = false;
    var raycaster = null, mouse = null, clock = null;
    var cleaningProgress = 0;
    var cleaningTarget = 0;
    var cleanliness = 100;
    var ragWet = 0;
    var isCleaning = false;
    var particles = [];
    var raf = 0, running = false;

    function loadThree() {
        if (THREE) return THREE;
        if (threeLoading) return threeLoading;
        threeLoading = new Promise(function (resolve, reject) {
            if (window.THREE) { THREE = window.THREE; resolve(THREE); return; }
            var s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js';
            s.onload = function () { THREE = window.THREE; resolve(THREE); };
            s.onerror = function () { reject(new Error('three load failed')); };
            document.head.appendChild(s);
        });
        return threeLoading;
    }

    function init() {
        return new Promise(function (resolve) {
            loadThree().then(function () {
                setupScene();
                createWorld();
                createHands();
                createBoards();
                createParticles();
                startCamera();
                setupControls();
                startLoop();
                resolve();
            });
        });
    }

    function setupScene() {
        // Initialize Three.js objects after loading
        raycaster = new THREE.Raycaster();
        mouse = new THREE.Vector2();
        clock = new THREE.Clock();
        
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setSize(800, 600);
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.shadowMap.enabled = true;
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x1a1a2e);

        camera = new THREE.PerspectiveCamera(75, 800 / 600, 0.1, 1000);
        camera.position.set(0, 1.6, 4);

        var light = new THREE.DirectionalLight(0xffffff, 1);
        light.position.set(5, 10, 2);
        light.castShadow = true;
        light.shadow.mapSize.set(1024, 1024);
        scene.add(light);

        var ambient = new THREE.AmbientLight(0x404040, 0.6);
        scene.add(ambient);
    }

    function createWorld() {
        var worldGeo = new THREE.BoxGeometry(40, 2, 30);
        var worldMat = new THREE.MeshStandardMaterial({ color: 0x2a2a4a, roughness: 0.8 });
        world = new THREE.Mesh(worldGeo, worldMat);
        world.position.y = -1;
        world.receiveShadow = true;
        scene.add(world);

        var wallGeo = new THREE.BoxGeometry(0.2, 4, 30);
        var wallMat = new THREE.MeshStandardMaterial({ color: 0x1e1e3a });
        var leftWall = new THREE.Mesh(wallGeo, wallMat);
        leftWall.position.set(-20, 1.9, 0);
        leftWall.receiveShadow = true;
        leftWall.castShadow = true;
        scene.add(leftWall);

        var rightWall = new THREE.Mesh(wallGeo, wallMat);
        rightWall.position.set(20, 1.9, 0);
        rightWall.receiveShadow = true;
        rightWall.castShadow = true;
        scene.add(rightWall);
    }

    function createHands() {
        var handGroup = new THREE.Group();

        var fingerGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8);
        var fingerMat = new THREE.MeshStandardMaterial({ color: 0xd4a47e });

        for (var i = 0; i < 5; i++) {
            var finger = new THREE.Mesh(fingerGeo, fingerMat);
            finger.position.set(0.1 * (i - 2), -0.3 - i * 0.15, 0.2);
            finger.rotation.z = Math.PI / 4;
            handGroup.add(finger);
        }

        var palmGeo = new THREE.BoxGeometry(0.18, 0.25, 0.2);
        var palmMat = new THREE.MeshStandardMaterial({ color: 0xd4a47e });
        var palm = new THREE.Mesh(palmGeo, palmMat);
        palm.castShadow = true;
        handGroup.add(palm);

        scene.add(handGroup);
        rag = handGroup;
    }

    function createBoards() {
        for (var i = 0; i < 3; i++) {
            var boardGeo = new THREE.BoxGeometry(5, 0.1, 3);
            var boardMat = new THREE.MeshStandardMaterial({ 
                color: 0x8a9a5b,
                roughness: 0.9
            });
            var board = new THREE.Mesh(boardGeo, boardMat);
            board.position.set(Math.random() * 20 - 10, -0.05, Math.random() * 20 - 10);
            board.castShadow = true;
            board.receiveShadow = true;
            board.userData = { dirty: Math.random() * 50 + 30, clean: 0 };
            scene.add(board);
            cleanableBoards.push(board);
        }
    }

    function createParticles() {
        // Particle system for cleaning spray effect
    }

    function startCamera() {
        camera.rotation.y = 0;
    }

    function setupControls() {
        // Mouse look
        document.addEventListener('mousemove', function (e) {
            if (!pointerLocked) return;
            var movementX = e.movementX || 0;
            var movementY = e.movementY || 0;
            camera.rotation.y -= movementX * 0.002;
            camera.rotation.x -= movementY * 0.002;
            camera.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, camera.rotation.x));
        });

        // Pointer lock
        document.addEventListener('click', function () {
            if (!pointerLocked) {
                renderer.domElement.requestPointerLock();
            }
        });

        document.addEventListener('pointerlockchange', function () {
            pointerLocked = !!document.pointerLockElement;
            if (pointerLocked) {
                showInstructions('WASD to move · E to clean · Space to spray · ESC to exit');
            } else {
                hideInstructions();
            }
        });

        // Keyboard
        document.addEventListener('keydown', function (e) {
            switch (e.code) {
                case 'KeyW': case 'ArrowUp': moveForward = true; break;
                case 'KeyS': case 'ArrowDown': moveBackward = true; break;
                case 'KeyA': case 'ArrowLeft': moveLeft = true; break;
                case 'KeyD': case 'ArrowRight': moveRight = true; break;
                case 'KeyQ': case 'KeyE': 
                    if (e.code === 'KeyQ') turnLeft = true;
                    else turnRight = true;
                    break;
                case 'Space':
                    e.preventDefault();
                    spray();
                    break;
                case 'Escape':
                    if (document.pointerLockElement) {
                        document.exitPointerLock();
                    }
                    break;
            }
        });

        document.addEventListener('keyup', function (e) {
            switch (e.code) {
                case 'KeyW': case 'ArrowUp': moveForward = false; break;
                case 'KeyS': case 'ArrowDown': moveBackward = false; break;
                case 'KeyA': case 'ArrowLeft': moveLeft = false; break;
                case 'KeyD': case 'ArrowRight': moveRight = false; break;
                case 'KeyQ': case 'ArrowE':
                    if (e.code === 'KeyQ') turnLeft = false;
                    else turnRight = false;
                    break;
            }
        });

        // Prevent context menu
        renderer.domElement.addEventListener('contextmenu', function (e) {
            e.preventDefault();
        });
    }

    function showInstructions(text) {
        // Show overlay instructions
    }

    function hideInstructions() {
        // Hide overlay instructions
    }

    function spray() {
        // Create spray particles with ASMR visual feedback
        createSprayParticles();
        playCleaningSound();
    }

    function createSprayParticles() {
        // Visual feedback for spraying
        for (var i = 0; i < 10; i++) {
            particles.push({
                x: camera.position.x + Math.random() * 0.2,
                y: camera.position.y - 0.3 + Math.random() * 0.1,
                z: camera.position.z - 0.5 - Math.random() * 0.2,
                vx: (Math.random() - 0.5) * 0.1,
                vy: Math.random() * 0.05 + 0.02,
                vz: -Math.random() * 0.3 - 0.2,
                life: 1,
                size: Math.random() * 0.05 + 0.02
            });
        }
    }

    function playCleaningSound() {
        // ASMR cleaning sound - could be loaded from audio file
        // This would play the wet wiping sound effect
    }

    function updateCleaning() {
        if (!pointerLocked) return;

        raycaster.setFromCamera(mouse, camera);
        var intersects = raycaster.intersectObjects(cleanableBoards);

        if (intersects.length > 0) {
            var board = intersects[0].object;
            var distance = intersects[0].distance;

            if (distance < 2) {
                cleaningTarget = board;
                cleaningProgress += 0.5;

                if (cleaningProgress >= 100) {
                    board.userData.clean += 20;
                    cleanliness = Math.min(100, cleanliness + 5);
                    ragWet = Math.min(10, ragWet + 0.5);
                    cleaningProgress = 0;

                    if (ragWet > 2) {
                        ragWet *= 0.95;
                    }

                    // Visual feedback
                    board.material.color.set(0x6a7a45);
                }
            }
        }

        // Clean boards over time if not dirty
        for (var i = 0; i < cleanableBoards.length; i++) {
            var b = cleanableBoards[i];
            if (b.userData.dirty > 0) {
                b.material.color.set(0x8a9a5b);
            }
        }
    }

    function update(delta) {
        if (!pointerLocked) return;

        var speed = 3;
        var velocity = new THREE.Vector3();

        if (moveForward) velocity.z -= 1;
        if (moveBackward) velocity.z += 1;
        if (moveLeft) velocity.x -= 1;
        if (moveRight) velocity.x += 1;

        if (velocity.lengthSq() > 0) {
            velocity.normalize();
            velocity.multiplyScalar(speed * delta);

            var direction = new THREE.Vector3();
            camera.getWorldDirection(direction);
            direction.y = 0;

            var right = new THREE.Vector3();
            right.crossVectors(direction, camera.up);

            camera.position.add(
                direction.clone().multiplyScalar(velocity.z),
                right.clone().multiplyScalar(velocity.x)
            );
        }

        // Update particles
        for (var i = particles.length - 1; i >= 0; i--) {
            var p = particles[i];
            p.x += p.vx * delta;
            p.y += p.vy * delta;
            p.z += p.vz * delta;
            p.life -= delta;
            if (p.life <= 0) {
                particles.splice(i, 1);
            }
        }

        updateCleaning();
    }

    function startLoop() {
        running = true;
        raf = requestAnimationFrame(loop);
    }

    function loop() {
        if (!running) return;
        
        var delta = clock.getDelta();
        update(delta);
        render();
        
        raf = requestAnimationFrame(loop);
    }

    function render() {
        renderer.render(scene, camera);
    }

    function resize() {
        var width = 800;
        var height = 600;
        renderer.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }

    // Public API
    window.CleaningBoards = {
        open: function (container) {
            container.innerHTML = '';
            container.appendChild(renderer.domElement);
            init().then(function () {
                showWelcome();
            });
        },
        close: function () {
            running = false;
            if (raf) cancelAnimationFrame(raf);
            if (rag) rag.visible = false;
        },
        getStats: function () {
            return {
                cleanliness: Math.round(cleanliness),
                clean: ragWet.toFixed(1)
            };
        }
    };

    function showWelcome() {
        // Show welcome screen with instructions
        // Prompt user to click to start
        document.addEventListener('click', function startGame() {
            if (!pointerLocked) {
                renderer.domElement.requestPointerLock();
                document.removeEventListener('click', startGame);
                hideWelcome();
            }
        }, { once: true });
    }

    function hideWelcome() {
        // Hide welcome overlay, start game
    }

    // Initialize immediately
    init();

})();