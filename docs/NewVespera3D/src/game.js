// New Vespera 3D - GTA VI Prototype with Babylon.js + Rapier
class NewVespera3D {
    constructor() {
        this.engine = null;
        this.scene = null;
        this.camera = null;
        this.player = null;
        this.cars = [];
        this.physics = null;
        this.playerBody = null;
        this.playerRigidBody = null;
        this.keys = {};
        this.lastTime = 0;
        this.currentView = 'game';
        this.taxi = null;
        this.uberOpen = false;
        this.destination = null;
        
        this.init();
    }

    async init() {
        // Babylon.js engine
        this.engine = new BABYLON.Engine(document.getElementById('gameCanvas'), true, {
            preserveDrawingBuffer: true,
            antialiasing: true
        });
        
        this.scene = new BABYLON.Scene(this.engine);
        // Set clear color to sky blue
        this.scene.clearColor = new BABYLON.Color4(0.53, 0.81, 0.92, 1.0);
        
        // Camera
        this.camera = new BABYLON.ArcRotateCamera(
            'camera',
            BABYLON.Tools.ToRadians(0),
            BABYLON.Tools.ToRadians(70),
            50,
            new BABYLON.Vector3(0, 10, 0),
            this.scene
        );
        this.camera.attachControl(this.scene.getEngine().getRenderingCanvas(), true);
        this.camera.wheelPrecision = 50;
        
        // Physics with Rapier
        await this.initPhysics();
        
        // Create city environment first
        this.createCity();
        
        // Create player car
        this.createPlayerVehicle();
        
        // Create lights after city and car
        this.createLights();
        
        // Lights
        this.createLights();
        
        // UI event hooks
        this.setupEventListeners();
        
        // Game loop
        this.engine.runRenderLoop(() => {
            this.update(this.engine.getDeltaTime() / 1000);
            this.render();
        });
        
        // Resize handler
        window.addEventListener('resize', () => {
            this.engine.resize();
        });
        
        console.log('New Vespera 3D initialized - Version 27.2.164-3D');
    }

    async initPhysics() {
        // Initialize Rapier physics world
        this.physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
        
        // Configure physics simulation
        this.physics.setTimestepSettings({
            minTimeStep: 1 / 60,
            maxTimeStepsPerFrame: 5
        });
    }

    createLights() {
        // Sky blue background handled in scene creation
        
        // Directional light (sun)
        const light = new BABYLON.DirectionalLight(
            'directionalLight',
            new BABYLON.Vector3(-1, -1.5, -1),
            this.scene
        );
        light.position = new BABYLON.Vector3(0, 50, 0);
        light.intensity = 1.2;
        
        // Ambient light
        this.scene.ambientColor = new BABYLON.Color3(0.5, 0.5, 0.6);
        
        // Point lights for street lamps
        this.createStreetLamps();
    }

    createStreetLamps() {
        const lampPositions = [
            [-150, 0, -75], [-100, 0, -75], [-50, 0, -75],
            [0, 0, -75], [50, 0, -75], [100, 0, -75], [150, 0, -75],
            [-150, 0, 75], [-100, 0, 75], [-50, 0, 75]
        ];
        
        lampPositions.forEach(pos => {
            const lamp = new BABYLON.MeshBuilder.CreateCylinder('lamp', { 
                height: 15, 
                diameter: 0.3,
                tessellation: 8 
            }, this.scene);
            lamp.position = new BABYLON.Vector3(pos[0], 7.5, pos[1]);
            lamp.material = new BABYLON.StandardMaterial('lampMat', this.scene);
            
            // Light at top of lamp
            const streetLight = new BABYLON.PointLight(
                'streetLight',
                new BABYLON.Vector3(pos[0], 14, pos[1]),
                5,
                this.scene
            );
            streetLight.color = new BABYLON.Color3(0.8, 0.8, 0.9);
            streetLight.range = 25;
        });
    }

    createCity() {
        // Road surface - 4 lanes, 200px wide (50px per lane)
        const road = BABYLON.MeshBuilder.CreateGround('road', { height: 200, width: 100 }, this.scene);
        const roadMat = new BABYLON.StandardMaterial('roadMat', this.scene);
        roadMat.diffuseColor = new BABYLON.Color3(0.2, 0.2, 0.2);
        road.material = roadMat;
        
        // Lane markings
        for (let i = 1; i < 4; i++) {
            const line = BABYLON.MeshBuilder.CreateBox('laneLine', { width: 0.5, height: 0.1, depth: 200 }, this.scene);
            line.position = new BABYLON.Vector3(0, 0.01, i * 50 - 75);
            line.rotation.y = Math.PI;
            line.material = new BABYLON.StandardMaterial('lineMat', this.scene);
        }
        
        // Buildings - simple boxes for prototype
        const buildingPositions = [
            { x: -150, z: -50, w: 40, h: 30, d: 30 },
            { x: -100, z: -50, w: 50, h: 40, d: 30 },
            { x: -50, z: -50, w: 35, h: 35, d: 30 },
            { x: 0, z: -50, w: 45, h: 25, d: 30 },
            { x: 50, z: -50, w: 40, h: 30, d: 30 },
            { x: 100, z: -50, w: 35, h: 35, d: 30 },
            // Reverse side
            { x: -150, z: 50, w: 40, h: 30, d: 30 },
            { x: -100, z: 50, w: 50, h: 40, d: 30 },
            { x: -50, z: 50, w: 35, h: 35, d: 30 },
            { x: 0, z: 50, w: 45, h: 25, d: 30 },
            { x: 50, z: 50, w: 40, h: 30, d: 30 }
        ];
        
        buildingPositions.forEach(pos => {
            const building = BABYLON.MeshBuilder.CreateBox('building', { 
                width: pos.w, 
                height: pos.h, 
                depth: pos.d 
            }, this.scene);
            building.position = new BABYLON.Vector3(pos.x, pos.h / 2, pos.z);
            const mat = new BABYLON.StandardMaterial('bldgMat', this.scene);
            const gray = 0.6 + Math.random() * 0.2;
            mat.diffuseColor = new BABYLON.Color3(gray, gray, gray);
            building.material = mat;
        });
        
        // Sidewalk (park area on one side)
        const sidewalk = BABYLON.MeshBuilder.CreateGround('sidewalk', { 
            height: 200, 
            width: 30 
        }, this.scene);
        sidewalk.position = new BABYLON.Vector3(0, 0.1, 100);
        const sidewalkMat = new BABYLON.StandardMaterial('sidewalkMat', this.scene);
        sidewalkMat.diffuseColor = new BABYLON.Color3(0.1, 0.4, 0.1);
        sidewalk.material = sidewalkMat;
        
        // Park grass patch
        const park = BABYLON.MeshBuilder.CreateDisc('park', { radius: 20 }, this.scene);
        park.position = new BABYLON.Vector3(80, 0.1, 80);
        const parkMat = new BABYLON.StandardMaterial('parkMat', this.scene);
        parkMat.diffuseColor = new BABYLON.Color3(0.1, 0.6, 0.1);
        park.material = parkMat;
        
        // Physics ground
        const groundCollider = this.physics.createCollisionShape(
            BABYLON.Vector3.Zero(),
            { shape: 'cuboid', halfExtents: [100, 1, 100] }
        );
    }

    createPlayerVehicle() {
        // Car body
        const carBody = BABYLON.MeshBuilder.CreateBox('carBody', { 
            width: 4.6, 
            height: 1.5, 
            depth: 2.0 
        }, this.scene);
        carBody.position = new BABYLON.Vector3(0, 0.75, 0);
        
        const carMat = new BABYLON.StandardMaterial('carMat', this.scene);
        carMat.diffuseColor = new BABYLON.Color3(0, 0.5, 0.8); // Blue
        carBody.material = carMat;
        
        this.player = {
            mesh: carBody,
            speed: 0,
            maxSpeed: 520, // Standard max speed
            acceleration: 450,
            turnSpeed: 3.0,
            angle: 0
        };
        
        // Create physics body for car
        const halfExtents = { x: 2.3, y: 0.75, z: 1.0 };
        const cuboidDesc = RAPIER.CuboidDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z);
        cuboidDesc.setRestitution(0.1);
        cuboidDesc.setFriction(0.5);
        
        this.playerRigidBody = this.physics.createRigidBody(cuboidDesc, carBody.getAbsolutePosition());
    }

    createNPCVehicle(position, color = 0xff0000) {
        const car = BABYLON.MeshBuilder.CreateBox('npcCar', { 
            width: 4.6, 
            height: 1.5, 
            depth: 2.0 
        }, this.scene);
        car.position = position;
        
        const mat = new BABYLON.StandardMaterial('npcMat', this.scene);
        mat.diffuseColor = new BABYLON.Color3(
            (color >> 16 & 0xff) / 255,
            (color >> 8 & 0xff) / 255,
            (color & 0xff) / 255
        );
        car.material = mat;
        
        // Physics
        const halfExtents = { x: 2.3, y: 0.75, z: 1.0 };
        const cuboidDesc = RAPIER.CuboidDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z);
        const body = this.physics.createRigidBody(cuboidDesc, position);
        
        this.cars.push({ mesh: car, body, speed: 0 });
        
        return car;
    }

    setupEventListeners() {
        window.addEventListener('keydown', (e) => {
            this.keys[e.key.toLowerCase()] = true;
            if (e.key === 'p') this.togglePhone();
            if (e.key === 'b') this.spawnNPCCar();
        });
        
        window.addEventListener('keyup', (e) => {
            this.keys[e.key.toLowerCase()] = false;
        });
    }

    togglePhone() {
        this.uberOpen = !this.uberOpen;
        this.updatePhoneUI();
    }

    updatePhoneUI() {
        const phoneUI = document.getElementById('phoneUI');
        phoneUI.classList.toggle('hidden', !this.uberOpen || this.currentView !== 'phone');
    }

    switchView(view) {
        this.currentView = view;
        const gameBtn = document.querySelector('[onclick="switchView(\'game\')"]');
        const phoneBtn = document.querySelector('[onclick="switchView(\'phone\')"]');
        const phoneUI = document.getElementById('phoneUI');
        
        if (gameBtn) gameBtn.classList.toggle('active', view === 'game');
        if (phoneBtn) phoneBtn.classList.toggle('active', view === 'phone');
        phoneUI.classList.toggle('hidden', view !== 'phone');
        
        if (view === 'game') {
            this.camera.attachControl(this.scene.getEngine().getRenderingCanvas(), true);
        } else {
            // Reset camera for phone view
            this.camera.detachControl();
        }
    }

    openUber() {
        alert('Uber app opened - select a ride type to hire');
    }

    hireTaxi(type) {
        const taxiTypes = {
            standard: { price: 1, speed: 1.0, seats: 4, name: 'Standard' },
            van: { price: 4, speed: 0.82, seats: 6, name: 'Van' },
            super: { price: 15, speed: 2.0, seats: 2, name: 'Super' },
            taxi: { price: 1, speed: 1.0, seats: 4, name: 'Taxi' }
        };
        
        const taxi = taxiTypes[type];
        if (taxi) {
            this.taxi = {
                type,
                ...taxi,
                arriveAt: Date.now() + (type === 'super' ? 2000 : 5000)
            };
            alert(`${taxi.name} car will arrive shortly! ($${taxi.price} base fare)`);
        }
    }

    spawnNPCCar() {
        const positions = [
            new BABYLON.Vector3(-100, 0, -20),
            new BABYLON.Vector3(-100, 0, 0),
            new BABYLON.Vector3(-100, 0, 20),
            new BABYLON.Vector3(100, 0, -20),
            new BABYLON.Vector3(100, 0, 0),
            new BABYLON.Vector3(100, 0, 20)
        ];
        
        const pos = positions[Math.floor(Math.random() * positions.length)];
        const colors = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0xff00ff];
        this.createNPCVehicle(pos, colors[Math.floor(Math.random() * colors.length)]);
    }

    update(deltaTime) {
        // Update physics
        this.physics.step();
        
        // Driving controls (only when not in phone view)
        if (this.currentView === 'game' && this.taxi === null) {
            this.handleDriving(deltaTime);
        }
        
        // Update taxis
        this.updateTaxis(deltaTime);
        
        // Update NPC cars AI
        this.updateNPCs(deltaTime);
        
        // Update FPS counter
        const fpsElem = document.getElementById('fps');
        if (fpsElem) {
            fpsElem.textContent = `FPS: ${Math.round(1/deltaTime)}`;
        }
        
        // Update camera to follow player
        if (this.player) {
            const camTarget = this.player.mesh.position;
            this.camera.position = new BABYLON.Vector3(
                camTarget.x,
                camTarget.y + 3,
                camTarget.z - 10
            );
            this.camera.target = camTarget;
        }
    }

    handleDriving(deltaTime) {
        // Forward/Backward
        if (this.keys['w'] || this.keys['arrowup']) {
            this.player.speed += this.player.acceleration * deltaTime;
        } else {
            this.player.speed *= 0.95; // Natural deceleration
        }
        
        if (this.keys['s'] || this.keys['arrowdown']) {
            this.player.speed -= this.player.acceleration * deltaTime * 0.5;
        }
        
        // Clamp speed
        this.player.speed = Math.min(Math.max(this.player.speed, 0), this.player.maxSpeed);
        
        // Turning - reduced sensitivity at high speeds
        let turnSpeed = this.player.turnSpeed;
        const speedRatio = Math.abs(this.player.speed) / 160;
        if (speedRatio > 1) {
            turnSpeed *= Math.max(0.3, 160 / Math.abs(this.player.speed)); // Min 30% turn at high speed
        }
        
        if (this.keys['a'] || this.keys['arrowleft']) {
            this.player.angle -= turnSpeed * deltaTime * 60;
        }
        if (this.keys['d'] || this.keys['arrowright']) {
            this.player.angle += turnSpeed * deltaTime * 60;
        }
        
        // Move player car
        const vx = Math.sin(this.player.angle) * this.player.speed * deltaTime;
        const vz = Math.cos(this.player.angle) * this.player.speed * deltaTime;
        this.player.mesh.position.x += vx;
        this.player.mesh.position.z += vz;
        
        // Update physics body position
        if (this.playerRigidBody) {
            this.playerRigidBody.setTranslation(this.player.mesh.position);
        }
    }

    updateTaxis(deltaTime) {
        if (!this.taxi) return;
        
        if (Date.now() >= this.taxi.arriveAt) {
            this.taxi.car = this.createNPCVehicle(
                new BABYLON.Vector3(0, 0.75, 0),
                0x00aaff
            );
            this.taxi.car.class = this.taxi.type;
            this.taxi.state = 'arrived';
            this.taxi.arrivedAt = Date.now();
            console.log(`Taxi arrived: ${this.taxi.type}`);
        }
    }

    updateNPCs(deltaTime) {
        this.cars.forEach(car => {
            // Simple patrol AI
            const time = Date.now() / 1000;
            const startX = car.mesh.position.x;
            const startZ = car.mesh.position.z;
            
            // Oscillate between points
            car.mesh.position.x = startX + Math.sin(time) * 5;
            car.mesh.position.z = startZ + Math.cos(time * 0.7) * 5;
            
            if (car.body) {
                car.body.setTranslation(car.mesh.position);
            }
        });
    }

    render() {
        this.engine.render(this.scene, this.camera);
    }

    dispose() {
        this.engine.dispose();
    }
}

// Global game instance
let game;
window.onload = () => {
    game = new NewVespera3D();
};

// UI functions
function switchView(view) {
    if (game) game.switchView(view);
}

function togglePhone() {
    if (game) game.togglePhone();
}

function openUber() {
    if (game) game.openUber();
}

function hireTaxi(type) {
    if (game) game.hireTaxi(type);
}

function spawnNPCCar() {
    if (game) game.spawnNPCCar();
}

// Handle window visibility for performance
document.addEventListener('visibilitychange', () => {
    if (game) {
        if (document.hidden) {
            game.engine.stopRenderLoop();
        } else {
            game.engine.runRenderLoop(() => {
                game.update(game.engine.getDeltaTime() / 1000);
                game.render();
            });
        }
    }
});