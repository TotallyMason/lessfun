// Vice City 3D - GTA VI Prototype
class ViceCity3D {
    constructor() {
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.player = null;
        this.cars = [];
        this.streetLights = [];
        this.lights = null;
        this.clock = new THREE.Clock();
        this.mixer = null;
        this.keys = {};
        this.lastTime = 0;
        this.fps = 0;
        this.fpsInterval = setInterval(() => this.updateFps(), 1000);
        
        this.init();
    }

    init() {
        // Scene setup
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x87ceeb); // Sky blue
        
        // Camera
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        this.camera.position.set(0, 10, 20);
        
        // Renderer (WebGPU when available, WebGL otherwise)
        this.renderer = window.createRenderer({ canvas: document.getElementById('gameCanvas'), antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = true;
        
        // Lighting
        this.lights = new THREE.DirectionalLight(0xffffff, 1);
        this.lights.position.set(10, 20, 10);
        this.lights.castShadow = true;
        this.scene.add(this.lights);
        
        const ambient = new THREE.AmbientLight(0x404040, 0.5);
        this.scene.add(ambient);
        
        // Ground - road
        const roadGeometry = new THREE.PlaneGeometry(200, 100, 1, 1);
        const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x333333 });
        const road = new THREE.Mesh(roadGeometry, roadMaterial);
        road.rotation.x = -Math.PI / 2;
        road.receiveShadow = true;
        this.scene.add(road);
        
        // Sidewalk
        const sidewalkGeometry = new THREE.PlaneGeometry(200, 8, 1, 1);
        const sidewalkMaterial = new THREE.MeshStandardMaterial({ color: 0x555555 });
        const sidewalk = new THREE.Mesh(sidewalkGeometry, sidewalkMaterial);
        sidewalk.rotation.x = -Math.PI / 2;
        sidewalk.position.y = 4;
        sidewalk.receiveShadow = true;
        this.scene.add(sidewalk);
        
        // Buildings - simple cubes
        this.createBuildings();
        
        // Create player car
        this.createPlayerCar();
        
        // Event listeners
        window.addEventListener('resize', () => this.onWindowResize());
        window.addEventListener('keydown', (e) => this.keys[e.key.toLowerCase()] = true);
        window.addEventListener('keyup', (e) => this.keys[e.key.toLowerCase()] = false);
        
        // Start game loop once the renderer is ready (WebGPU inits async)
        const ready = this.renderer.__webgpuInit ? this.renderer.__webgpuInit : Promise.resolve();
        ready.then(() => requestAnimationFrame((time) => this.animate(time)));
    }

    createBuildings() {
        // Simple building function
        const createBuilding = (x, z, width, height, depth, color) => {
            const geometry = new THREE.BoxGeometry(width, height, depth);
            const material = new THREE.MeshStandardMaterial({ color });
            const building = new THREE.Mesh(geometry, material);
            building.castShadow = true;
            building.receiveShadow = true;
            building.position.set(x, height/2, z);
            this.scene.add(building);
        };
        
        // Buildings along the street
        createBuilding(-85, -10, 30, 20, 30, 0x888888); // Building 1
        createBuilding(-55, -10, 40, 25, 30, 0x999999); // Building 2
        createBuilding(-25, -10, 20, 15, 30, 0x777777); // Building 3
        createBuilding(5, -10, 35, 30, 30, 0xaaaaaa); // Building 4
        createBuilding(40, -10, 25, 22, 30, 0x888888); // Building 5
        
        // Park area
        const parkGeometry = new THREE.CircleGeometry(15, 32);
        const parkMaterial = new THREE.MeshStandardMaterial({ color: 0x228B22 });
        const park = new THREE.Mesh(parkGeometry, parkMaterial);
        park.rotation.x = -Math.PI / 2;
        park.position.set(25, 0.01, 35);
        park.receiveShadow = true;
        this.scene.add(park);
    }

    createPlayerCar() {
        // Car body
        const carBodyGeometry = new THREE.BoxGeometry(4, 1.5, 2);
        const carBodyMaterial = new THREE.MeshStandardMaterial({ color: 0xff0000 });
        const carBody = new THREE.Mesh(carBodyGeometry, carBodyMaterial);
        carBody.castShadow = true;
        carBody.receiveShadow = true;
        
        // Car roof/wheels
        const wheelGeometry = new THREE.CylinderGeometry(0.6, 0.6, 0.4, 16);
        const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x333333 });
        
        const wheels = [];
        for (let i = 0; i < 4; i++) {
            const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
            wheel.castShadow = true;
            const x = i % 2 === 0 ? 1.2 : -1.2;
            const z = i < 2 ? 1 : -1;
            wheel.position.set(x, -0.7, z);
            wheels.push(wheel);
            this.scene.add(wheel);
        }
        
        // Assemble car
        this.player = new THREE.Group();
        this.player.add(carBody);
        this.player.add(...wheels);
        this.player.position.set(0, 0.75, 0);
        this.scene.add(this.player);
        
        // Camera follow
        this.camera.position.set(0, 5, -10);
        this.camera.lookAt(this.player.position);
    }

    spawnCar() {
        // Clone player car as NPC car
        const carGeometry = new THREE.BoxGeometry(4, 1.5, 2);
        const carMaterial = new THREE.MeshStandardMaterial({ color: Math.random() * 0xffffff });
        const car = new THREE.Mesh(carGeometry, carMaterial);
        car.position.set(
            Math.random() * 80 - 40,
            0.75,
            Math.random() * 40 - 20
        );
        car.castShadow = true;
        car.receiveShadow = true;
        this.cars.push(car);
        this.scene.add(car);
    }

    update(delta) {
        // Movement
        const speed = 0.1;
        const turnSpeed = 0.02;
        
        // Forward/backward
        if (this.keys['w'] || this.keys['arrowup']) {
            this.player.position.x += Math.sin(this.player.rotation.y) * speed * 20;
            this.player.position.z -= Math.cos(this.player.rotation.y) * speed * 20;
        }
        if (this.keys['s'] || this.keys['arrowdown']) {
            this.player.position.x -= Math.sin(this.player.rotation.y) * speed * 20;
            this.player.position.z += Math.cos(this.player.rotation.y) * speed * 20;
        }
        
        // Turning
        if (this.keys['a'] || this.keys['arrowleft']) {
            this.player.rotation.y += turnSpeed;
        }
        if (this.keys['d'] || this.keys['arrowright']) {
            this.player.rotation.y -= turnSpeed;
        }
        
        // Update cars
        this.cars.forEach(car => {
            // Simple AI: move towards player
            const dx = this.player.position.x - car.position.x;
            const dz = this.player.position.z - car.position.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            if (dist > 0) {
                car.position.x += (dx / dist) * speed * 5;
                car.position.z += (dz / dist) * speed * 5;
            }
        });
        
        // Camera follow
        this.camera.position.lerp(
            new THREE.Vector3(
                this.player.position.x,
                this.player.position.y + 5,
                this.player.position.z - 10
            ),
            0.1
        );
        this.camera.lookAt(this.player.position);
        
        // Update NPC cars periodically
        if (Math.random() < 0.001) {
            this.spawnCar();
        }
    }

    updateFps() {
        document.getElementById('fpsCounter').textContent = `FPS: ${this.fps}`;
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    animate(time) {
        const delta = this.clock.getDelta();
        this.fps = 1 / delta;
        
        this.update(delta);
        
        this.renderer.render(this.scene, this.camera);
        
        requestAnimationFrame((t) => this.animate(t));
    }
}

// Global functions for UI
let game;
async function startGame() {
    if (!game) {
        await window.__threeReady;
        game = new ViceCity3D();
    }
}
function toggleVehicleSpawn() {
    if (game) game.spawnCar();
}