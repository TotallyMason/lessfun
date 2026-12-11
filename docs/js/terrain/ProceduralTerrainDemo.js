/**
 * Demo: How to use ProceduralTerrain in your game
 * 
 * This shows integration with Babylon.js for rendering,
 * but the generator works with any renderer (Canvas 2D, PixiJS, Phaser, etc.)
 */

// ============================================================
// BASIC USAGE
// ============================================================

// Create terrain generator
const terrain = new ProceduralTerrain({
    seed: 12345,           // Same seed = same world
    chunkSize: 64,         // 64x64 tiles per chunk
    tileSize: 1,           // 1 world unit per tile
    noiseScale: 0.01,      // Larger = more zoomed out features
    seaLevel: 0.35,        // 0-1, where water starts
    resourceDensity: 0.02, // Base resource spawn chance
    riverChance: 0.001,    // River frequency
    roadSpacing: 200       // Road grid spacing
});

// Get a chunk
const chunk = terrain.getChunk(0, 0);
console.log(`Chunk (0,0): ${chunk.bounds.minX} to ${chunk.bounds.maxX}`);
console.log(`Tiles: ${chunk.tiles.length}x${chunk.tiles[0].length}`);

// Access a specific tile
const tile = terrain.getTile(100, 50);
console.log(`Tile at (100,50): ${tile.biome} - elevation: ${tile.elevation.toFixed(3)}`);

// Find resources
const resources = terrain.getResources(100, 50);
console.log('Resources:', resources);

// Find nearest biome
const nearestForest = terrain.findNearestBiome(100, 50, 'forest', 500);
console.log('Nearest forest:', nearestForest);

// ============================================================
// BABYLON.JS RENDERING EXAMPLE
// ============================================================

/*
// In your Babylon.js scene setup:

async function renderTerrainChunk(terrain, scene, chunkX, chunkY) {
    const chunk = terrain.getChunk(chunkX, chunkY);
    const tileSize = terrain.tileSize;
    
    // Create instanced meshes for each biome type
    const biomeMeshes = new Map();
    
    // Create base tile mesh (plane)
    const tileMesh = BABYLON.MeshBuilder.CreateGround('tile', {
        width: tileSize,
        height: tileSize,
        subdivisions: 1
    }, scene);
    tileMesh.isVisible = false; // Template only
    
    // Materials for each biome
    const biomeMaterials = {};
    for (const [id, biome] of Object.entries(terrain.biomes)) {
        const mat = new BABYLON.StandardMaterial(`biome_${id}`, scene);
        mat.diffuseColor = BABYLON.Color3.FromHexString(biome.color.replace('#', ''));
        mat.specularColor = BABYLON.Color3.Black();
        biomeMaterials[id] = mat;
    }
    
    // Create instanced meshes
    const instances = new Map();
    for (const [id, biome] of Object.entries(terrain.biomes)) {
        const instancesList = [];
        for (let x = 0; x < chunk.chunkSize; x++) {
            for (let y = 0; y < chunk.chunkSize; y++) {
                const tile = chunk.tiles[x][y];
                if (tile.biome === biome.id) {
                    instancesList.push({
                        position: new BABYLON.Vector3(
                            (chunkX * terrain.chunkSize + x) * tileSize,
                            0,
                            (chunkY * terrain.chunkSize + y) * tileSize
                        ),
                        rotation: new BABYLON.Vector3(0, 0, 0),
                        scaling: new BABYLON.Vector3(1, 1, 1)
                    });
                }
            }
        }
        
        if (instancesList.length > 0) {
            const instancedMesh = new BABYLON.InstancedMesh(`biome_${biome.id}`, tileMesh, scene);
            instancesList.forEach((inst, i) => {
                instancedMesh.instances[i] = {
                    position: inst.position,
                    rotation: inst.rotation,
                    scaling: inst.scaling
                };
            }
            instancedMesh.material = biomeMaterials[biome.id];
            instances.set(biome.id, instancedMesh);
        }
    }
    
    return { instances, biomeMaterials };
}

// Usage in render loop:
// const rendered = await renderTerrainChunk(terrain, scene, 0, 0);
*/

// ============================================================
// CANVAS 2D RENDERING EXAMPLE
// ============================================================

/*
function renderTerrainCanvas(terrain, canvas, cameraX, cameraY, zoom = 1) {
    const ctx = canvas.getContext('2d');
    const tileSize = terrain.tileSize * zoom;
    const screenTilesX = Math.ceil(canvas.width / tileSize) + 2;
    const screenTilesY = Math.ceil(canvas.height / tileSize) + 2;
    
    const startX = Math.floor(cameraX / tileSize) - 1;
    const startY = Math.floor(cameraY / tileSize) - 1;
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    for (let x = 0; x < screenTilesX; x++) {
        for (let y = 0; y < screenTilesY; y++) {
            const wx = startX + x;
            const wy = startY + y;
            const tile = terrain.getTile(wx, wy);
            
            const sx = (wx - cameraX / tileSize) * tileSize;
            const sy = (wy - cameraY / tileSize) * tileSize;
            
            // Draw biome color
            ctx.fillStyle = tile.color;
            ctx.fillRect(sx, sy, tileSize + 1, tileSize + 1);
            
            // Draw resources as small dots
            if (tile.resources.length > 0) {
                ctx.fillStyle = '#ffff00';
                ctx.fillRect(sx + tileSize * 0.8, sy + tileSize * 0.8, 3, 3);
            }
            
            // Draw rivers
            if (tile.isRiver) {
                ctx.strokeStyle = '#2a5a8a';
                ctx.lineWidth = 2;
                ctx.strokeRect(sx, sy, tileSize, tileSize);
            }
            
            // Draw roads
            if (tile.isRoad) {
                ctx.strokeStyle = '#666666';
                ctx.lineWidth = 3;
                ctx.strokeRect(sx + 1, sy + 1, tileSize - 2, tileSize - 2);
            }
        }
    }
    
    // Draw grid (optional)
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= screenTilesX; x++) {
        ctx.beginPath();
        ctx.moveTo(x * tileSize - cameraX % tileSize, 0);
        ctx.lineTo(x * tileSize - cameraX % tileSize, canvas.height);
        ctx.stroke();
    }
    for (let y = 0; y <= screenTilesY; y++) {
        ctx.beginPath();
        ctx.moveTo(0, y * tileSize - cameraY % tileSize);
        ctx.lineTo(canvas.width, y * tileSize - cameraY % tileSize);
        ctx.stroke();
    }
}

// Usage:
// const canvas = document.getElementById('gameCanvas');
// function gameLoop() {
//     renderTerrainCanvas(terrain, canvas, camera.x, camera.y, zoom);
//     requestAnimationFrame(gameLoop);
// }
*/

// ============================================================
// PATHFINDING INTEGRATION
// ============================================================

/*
// A* pathfinding using terrain movement costs
function findPath(terrain, startX, startY, endX, endY) {
    const openSet = [];
    const closedSet = new Set();
    const cameFrom = new Map();
    const gScore = new Map();
    const fScore = new Map();
    
    const key = (x, y) => `${x},${y}`;
    const heuristic = (x, y) => Math.abs(x - endX) + Math.abs(y - endY);
    
    const startKey = key(startX, startY);
    gScore.set(startKey, 0);
    fScore.set(startKey, heuristic(startX, startY));
    openSet.push({ x: startX, y: startY, f: fScore.get(startKey) });
    
    while (openSet.length > 0) {
        // Find lowest fScore
        openSet.sort((a, b) => a.f - b.f);
        const current = openSet.shift();
        const currentKey = key(current.x, current.y);
        
        if (current.x === endX && current.y === endY) {
            // Reconstruct path
            const path = [];
            let curr = currentKey;
            while (cameFrom.has(curr)) {
                const [x, y] = curr.split(',').map(Number);
                path.unshift({ x, y });
                curr = cameFrom.get(curr);
            }
            path.unshift({ x: startX, y: startY });
            return path;
        }
        
        closedSet.add(currentKey);
        
        // Check neighbors
        const neighbors = [
            [current.x + 1, current.y],
            [current.x - 1, current.y],
            [current.x, current.y + 1],
            [current.x, current.y - 1]
        ];
        
        for (const [nx, ny] of neighbors) {
            const nKey = key(nx, ny);
            if (closedSet.has(nKey)) continue;
            
            const tile = terrain.getTile(nx, ny);
            if (!tile.walkable) continue;
            
            const cost = tile.movementCost;
            const tentativeG = gScore.get(currentKey) + cost;
            
            if (!gScore.has(nKey) || tentativeG < gScore.get(nKey)) {
                cameFrom.set(nKey, currentKey);
                gScore.set(nKey, tentativeG);
                fScore.set(nKey, tentativeG + heuristic(nx, ny));
                
                if (!openSet.some(n => n.x === nx && n.y === ny)) {
                    openSet.push({ x: nx, y: ny, f: fScore.get(nKey) });
                }
            }
        }
    }
    
    return null; // No path found
}
*/

// ============================================================
// WORLD EVENTS / DYNAMIC CONTENT
// ============================================================

/*
// Generate world events at runtime
function generateWorldEvents(terrain, playerX, playerY, radius = 500) {
    const events = [];
    const eventTypes = [
        { type: 'meteor', chance: 0.0001, biome: 'plains' },
        { type: 'caravan', chance: 0.001, biome: 'road' },
        { type: 'monster_camp', chance: 0.002, biome: 'forest' },
        { type: 'resource_vein', chance: 0.001, biome: 'mountains' },
        { type: 'ancient_ruin', chance: 0.0005, biome: 'desert' },
        { type: 'trader', chance: 0.002, biome: 'road' },
        { type: 'bandit_ambush', chance: 0.001, biome: 'badlands' }
    ];
    
    for (let x = -radius; x <= radius; x += 10) {
        for (let y = -radius; y <= radius; y += 10) {
            const wx = playerX + x;
            const wy = playerY + y;
            const tile = terrain.getTile(wx, wy);
            
            for (const event of eventTypes) {
                if (tile.biome === event.biome && Math.random() < event.chance) {
                    terrain.generatePOIsAt(wx, wy, event.type);
                }
            }
        }
    }
}
*/

// ============================================================
// SAVE/LOAD WORLD STATE
// ============================================================

/*
function saveWorld(terrain) {
    const saveData = {
        seed: terrain.seed,
        chunks: {}
    };
    
    // Only save modified chunks (with entities, POIs, or player changes)
    for (const [key, chunk] of terrain.chunkCache.entries()) {
        if (chunk.entities.length > 0 || chunk.pois.length > 0) {
            saveData.chunks[key] = {
                entities: chunk.entities,
                pois: chunk.pois,
                resources: chunk.resources
            };
        }
    }
    
    localStorage.setItem('world_save', JSON.stringify(saveData));
}

function loadWorld(terrain, saveData) {
    terrain.seed = saveData.seed;
    terrain.clearCache();
    
    for (const [key, data] of Object.entries(saveData.chunks)) {
        const [cx, cy] = key.split(',').map(Number);
        const chunk = terrain.getChunk(cx, cy);
        chunk.entities = data.entities;
        chunk.pois = data.pois;
        chunk.resources = data.resources;
    }
}
*/

// ============================================================
// EXPORT
// ============================================================

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ProceduralTerrain };
} else if (typeof window !== 'undefined') {
    window.ProceduralTerrainDemo = {
        // The examples above are commented out for reference
        // Copy/paste into your game code as needed
    };
}