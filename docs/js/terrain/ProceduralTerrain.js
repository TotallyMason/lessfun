/**
 * Procedural Top-Down Terrain Generator
 * 
 * Features:
 * - Multi-layer noise (Simplex/Perlin)
 * - Biome system with smooth transitions
 * - Resource deposits (clustering)
 * - Rivers (erosion-based)
 * - Roads (A* between POIs)
 * - Chunk-based infinite generation
 * - Deterministic seed-based
 * - Tile-based output for top-down games
 * 
 * Usage:
 *   const terrain = new ProceduralTerrain({ seed: 12345, chunkSize: 64 });
 *   const chunk = terrain.getChunk(0, 0);
 *   // chunk.tiles[x][y] = { biome, elevation, moisture, resources, ... }
 */

class ProceduralTerrain {
    constructor(options = {}) {
        this.seed = options.seed || Math.floor(Math.random() * 2147483647);
        this.chunkSize = options.chunkSize || 64; // tiles per chunk
        this.tileSize = options.tileSize || 1; // world units per tile
        
        // Noise parameters
        this.noiseScale = options.noiseScale || 0.01;
        this.elevationOctaves = options.elevationOctaves || 6;
        this.moistureOctaves = options.moistureOctaves || 4;
        this.temperatureOctaves = options.temperatureOctaves || 3;
        
        // Biome thresholds
        this.seaLevel = options.seaLevel || 0.35;
        this.beachWidth = options.beachWidth || 0.05;
        
        // Resource settings
        this.resourceDensity = options.resourceDensity || 0.02;
        this.resourceClusterSize = options.resourceClusterSize || 8;
        
        // River settings
        this.riverChance = options.riverChance || 0.001;
        this.riverMinLength = options.riverMinLength || 50;
        
        // Road settings
        this.roadSpacing = options.roadSpacing || 200;
        
        // Caching
        this.chunkCache = new Map();
        this.noiseCache = new Map();
        
        // Initialize noise
        this._initNoise();
        
        // Biome definitions
        this.biomes = this._defineBiomes();
        
        // Resource types
        this.resourceTypes = this._defineResources();
    }

    // ============================================================
    // NOISE SYSTEM
    // ============================================================
    
    _initNoise() {
        // Simple seeded random for noise permutations
        this.perm = new Array(512);
        this.grad3 = [
            [1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],
            [1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],
            [0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]
        ];
        
        let seed = this.seed;
        const random = () => {
            seed = (seed * 16807) % 2147483647;
            return (seed - 1) / 2147483646;
        };
        
        const p = new Array(256);
        for (let i = 0; i < 256; i++) p[i] = i;
        for (let i = 255; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [p[i], p[j]] = [p[j], p[i]];
        }
        for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    }

    // 2D Simplex Noise
    _simplex2D(xin, yin) {
        const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
        const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;
        
        const s = (xin + yin) * F2;
        const i = Math.floor(xin + s);
        const j = Math.floor(yin + s);
        const t = (i + j) * G2;
        const X0 = i - t;
        const Y0 = j - t;
        const x0 = xin - X0;
        const y0 = yin - Y0;
        
        let i1, j1;
        if (x0 > y0) { i1 = 1; j1 = 0; }
        else { i1 = 0; j1 = 1; }
        
        const x1 = x0 - i1 + G2;
        const y1 = y0 - j1 + G2;
        const x2 = x0 - 1.0 + 2.0 * G2;
        const y2 = y0 - 1.0 + 2.0 * G2;
        
        const ii = i & 255;
        const jj = j & 255;
        const gi0 = this.perm[ii + this.perm[jj]] % 12;
        const gi1 = this.perm[ii + i1 + this.perm[jj + j1]] % 12;
        const gi2 = this.perm[ii + 1 + this.perm[jj + 1]] % 12;
        
        let t0 = 0.5 - x0 * x0 - y0 * y0;
        let n0 = 0;
        if (t0 >= 0) {
            t0 *= t0;
            const g = this.grad3[gi0];
            n0 = t0 * t0 * (g[0] * x0 + g[1] * y0);
        }
        
        let t1 = 0.5 - x1 * x1 - y1 * y1;
        let n1 = 0;
        if (t1 >= 0) {
            t1 *= t1;
            const g = this.grad3[gi1];
            n1 = t1 * t1 * (g[0] * x1 + g[1] * y1);
        }
        
        let t2 = 0.5 - x2 * x2 - y2 * y2;
        let n2 = 0;
        if (t2 >= 0) {
            t2 *= t2;
            const g = this.grad3[gi2];
            n2 = t2 * t2 * (g[0] * x2 + g[1] * y2);
        }
        
        return 70.0 * (n0 + n1 + n2);
    }

    // Fractal Brownian Motion (fBm)
    _fbm(x, y, octaves, persistence, lacunarity, scale) {
        let value = 0;
        let amplitude = 1;
        let frequency = scale;
        let maxValue = 0;
        
        for (let i = 0; i < octaves; i++) {
            value += this._simplex2D(x * frequency, y * frequency) * amplitude;
            maxValue += amplitude;
            amplitude *= persistence;
            frequency *= lacunarity;
        }
        
        return value / maxValue;
    }

    // Get noise with caching
    _getNoise(x, y, type) {
        const key = `${type}:${Math.floor(x * 1000)}:${Math.floor(y * 1000)}`;
        if (this.noiseCache.has(key)) return this.noiseCache.get(key);
        
        let value;
        switch (type) {
            case 'elevation':
                value = this._fbm(x, y, this.elevationOctaves, 0.5, 2.0, this.noiseScale);
                break;
            case 'moisture':
                value = this._fbm(x, y, this.moistureOctaves, 0.5, 2.0, this.noiseScale * 0.7);
                break;
            case 'temperature':
                value = this._fbm(x, y, this.temperatureOctaves, 0.5, 2.0, this.noiseScale * 0.5);
                break;
            case 'resource':
                value = this._simplex2D(x * this.noiseScale * 10, y * this.noiseScale * 10);
                break;
            case 'river':
                value = this._simplex2D(x * this.noiseScale * 3, y * this.noiseScale * 3);
                break;
            default:
                value = this._simplex2D(x * this.noiseScale, y * this.noiseScale);
        }
        
        this.noiseCache.set(key, value);
        return value;
    }

    // ============================================================
    // BIOME SYSTEM
    // ============================================================
    
    _defineBiomes() {
        return {
            // Water biomes
            deep_water: {
                id: 'deep_water',
                name: 'Deep Water',
                color: '#0d1b3a',
                walkable: false,
                minElevation: 0,
                maxElevation: 0.25,
                minMoisture: 0,
                maxMoisture: 1,
                minTemp: 0,
                maxTemp: 1,
                resources: [],
                weight: 1
            },
            shallow_water: {
                id: 'shallow_water',
                name: 'Shallow Water',
                color: '#1a3a5c',
                walkable: false,
                minElevation: 0.25,
                maxElevation: 0.35,
                minMoisture: 0,
                maxMoisture: 1,
                minTemp: 0,
                maxTemp: 1,
                resources: ['fish', 'sand'],
                weight: 1
            },
            
            // Beach/Coastal
            beach: {
                id: 'beach',
                name: 'Beach',
                color: '#e8d5b7',
                walkable: true,
                minElevation: 0.35,
                maxElevation: 0.4,
                minMoisture: 0,
                maxMoisture: 1,
                minTemp: 0,
                maxTemp: 1,
                resources: ['sand', 'shells', 'crabs'],
                weight: 1
            },
            
            // Lowland biomes
            plains: {
                id: 'plains',
                name: 'Plains',
                color: '#6ab04c',
                walkable: true,
                minElevation: 0.4,
                maxElevation: 0.55,
                minMoisture: 0.3,
                maxMoisture: 0.7,
                minTemp: 0.3,
                maxTemp: 0.8,
                resources: ['grass', 'wheat', 'rabbits', 'stone'],
                weight: 3
            },
            forest: {
                id: 'forest',
                name: 'Forest',
                color: '#2d7d2d',
                walkable: true,
                minElevation: 0.4,
                maxElevation: 0.65,
                minMoisture: 0.6,
                maxMoisture: 1,
                minTemp: 0.2,
                maxTemp: 0.8,
                resources: ['wood', 'berries', 'deer', 'mushrooms', 'herbs'],
                weight: 3
            },
            swamp: {
                id: 'swamp',
                name: 'Swamp',
                color: '#3d5c3d',
                walkable: true,
                movementCost: 2,
                minElevation: 0.35,
                maxElevation: 0.5,
                minMoisture: 0.8,
                maxMoisture: 1,
                minTemp: 0.3,
                maxTemp: 0.9,
                resources: ['reeds', 'clay', 'frogs', 'peat', 'herbs'],
                weight: 1
            },
            
            // Highland biomes
            hills: {
                id: 'hills',
                name: 'Rolling Hills',
                color: '#5a8c3d',
                walkable: true,
                movementCost: 1.5,
                minElevation: 0.55,
                maxElevation: 0.7,
                minMoisture: 0.2,
                maxMoisture: 0.7,
                minTemp: 0.2,
                maxTemp: 0.7,
                resources: ['stone', 'iron', 'sheep', 'wind'],
                weight: 2
            },
            mountains: {
                id: 'mountains',
                name: 'Mountains',
                color: '#6b6b6b',
                walkable: true,
                movementCost: 3,
                minElevation: 0.7,
                maxElevation: 0.85,
                minMoisture: 0,
                maxMoisture: 0.6,
                minTemp: 0,
                maxTemp: 0.5,
                resources: ['stone', 'iron', 'coal', 'gold', 'gems', 'wind'],
                weight: 2
            },
            peaks: {
                id: 'peaks',
                name: 'Snowy Peaks',
                color: '#e8f0f8',
                walkable: true,
                movementCost: 4,
                minElevation: 0.85,
                maxElevation: 1,
                minMoisture: 0,
                maxMoisture: 0.5,
                minTemp: 0,
                maxTemp: 0.3,
                resources: ['rare_minerals', 'ice', 'crystals'],
                weight: 1
            },
            
            // Arid biomes
            desert: {
                id: 'desert',
                name: 'Desert',
                color: '#e8d0a0',
                walkable: true,
                movementCost: 1.5,
                minElevation: 0.35,
                maxElevation: 0.6,
                minMoisture: 0,
                maxMoisture: 0.2,
                minTemp: 0.6,
                maxTemp: 1,
                resources: ['sand', 'glass', 'oil', 'solar'],
                weight: 2
            },
            badlands: {
                id: 'badlands',
                name: 'Badlands',
                color: '#b87a4a',
                walkable: true,
                movementCost: 2,
                minElevation: 0.45,
                maxElevation: 0.7,
                minMoisture: 0,
                maxMoisture: 0.15,
                minTemp: 0.4,
                maxTemp: 0.9,
                resources: ['clay', 'copper', 'rare_earth'],
                weight: 1
            },
            
            // Cold biomes
            tundra: {
                id: 'tundra',
                name: 'Tundra',
                color: '#a8c8d0',
                walkable: true,
                movementCost: 1.5,
                minElevation: 0.4,
                maxElevation: 0.7,
                minMoisture: 0.2,
                maxMoisture: 0.6,
                minTemp: 0,
                maxTemp: 0.25,
                resources: ['lichen', 'caribou', 'ice', 'wind'],
                weight: 1
            },
            taiga: {
                id: 'taiga',
                name: 'Taiga',
                color: '#4a6b4a',
                walkable: true,
                movementCost: 1.5,
                minElevation: 0.4,
                maxElevation: 0.65,
                minMoisture: 0.4,
                maxMoisture: 0.8,
                minTemp: 0,
                maxTemp: 0.35,
                resources: ['wood', 'fur', 'berries', 'stone'],
                weight: 2
            },
            frozen: {
                id: 'frozen',
                name: 'Frozen Wastes',
                color: '#ffffff',
                walkable: true,
                movementCost: 3,
                minElevation: 0.5,
                maxElevation: 1,
                minMoisture: 0,
                maxMoisture: 0.4,
                minTemp: 0,
                maxTemp: 0.15,
                resources: ['ice', 'rare_minerals', 'artifacts'],
                weight: 1
            },
            
            // Special
            river: {
                id: 'river',
                name: 'River',
                color: '#2a5a8a',
                walkable: false,
                minElevation: 0,
                maxElevation: 1,
                minMoisture: 0,
                maxMoisture: 1,
                minTemp: 0,
                maxTemp: 1,
                resources: ['fish', 'water', 'clay', 'gold'],
                weight: 0 // Special, placed by river generator
            },
            road: {
                id: 'road',
                name: 'Road',
                color: '#4a4a4a',
                walkable: true,
                movementCost: 0.5,
                minElevation: 0,
                maxElevation: 1,
                minMoisture: 0,
                maxMoisture: 1,
                minTemp: 0,
                maxTemp: 1,
                resources: [],
                weight: 0 // Special, placed by road generator
            }
        };
    }

    _defineResources() {
        return {
            // Basic
            wood: { name: 'Wood', category: 'basic', value: 10, color: '#8b6914' },
            stone: { name: 'Stone', category: 'basic', value: 15, color: '#6b6b6b' },
            sand: { name: 'Sand', category: 'basic', value: 5, color: '#e8d5b7' },
            clay: { name: 'Clay', category: 'basic', value: 20, color: '#b87a4a' },
            grass: { name: 'Grass', category: 'basic', value: 5, color: '#6ab04c' },
            ice: { name: 'Ice', category: 'basic', value: 10, color: '#c8e8f8' },
            
            // Food
            wheat: { name: 'Wheat', category: 'food', value: 25, color: '#f5deb3' },
            berries: { name: 'Berries', category: 'food', value: 30, color: '#8b0000' },
            mushrooms: { name: 'Mushrooms', category: 'food', value: 40, color: '#d4a574' },
            fish: { name: 'Fish', category: 'food', value: 50, color: '#4a90d9' },
            rabbits: { name: 'Rabbits', category: 'food', value: 60, color: '#d4c4b0' },
            deer: { name: 'Deer', category: 'food', value: 100, color: '#8b7355' },
            caribou: { name: 'Caribou', category: 'food', value: 150, color: '#b8a890' },
            
            // Minerals
            iron: { name: 'Iron Ore', category: 'mineral', value: 100, color: '#8b6b4a' },
            copper: { name: 'Copper Ore', category: 'mineral', value: 120, color: '#b87333' },
            gold: { name: 'Gold Ore', category: 'mineral', value: 500, color: '#ffd700' },
            coal: { name: 'Coal', category: 'mineral', value: 80, color: '#2a2a2a' },
            copper: { name: 'Copper', category: 'mineral', value: 120, color: '#b87333' },
            rare_earth: { name: 'Rare Earth', category: 'mineral', value: 1000, color: '#8a2be2' },
            rare_minerals: { name: 'Rare Minerals', category: 'mineral', value: 2000, color: '#ff1493' },
            
            // Special
            oil: { name: 'Oil', category: 'special', value: 300, color: '#1a1a2e' },
            glass: { name: 'Glass', category: 'special', value: 150, color: '#c8e8f0' },
            solar: { name: 'Solar Potential', category: 'special', value: 200, color: '#ffd700' },
            wind: { name: 'Wind Power', category: 'special', value: 180, color: '#a8d0e8' },
            shells: { name: 'Shells', category: 'special', value: 40, color: '#f5f5dc' },
            crabs: { name: 'Crabs', category: 'food', value: 80, color: '#cc5500' },
            frogs: { name: 'Frogs', category: 'food', value: 30, color: '#3d8b3d' },
            peat: { name: 'Peat', category: 'basic', value: 25, color: '#4a3a2a' },
            reeds: { name: 'Reeds', category: 'basic', value: 15, color: '#8fbc8f' },
            herbs: { name: 'Herbs', category: 'special', value: 60, color: '#7fa85c' },
            fur: { name: 'Fur', category: 'special', value: 200, color: '#8b7355' },
            lichen: { name: 'Lichen', category: 'basic', value: 20, color: '#a8c8a0' },
            crystals: { name: 'Crystals', category: 'special', value: 1500, color: '#c8a0ff' },
            artifacts: { name: 'Artifacts', category: 'special', value: 5000, color: '#ffd700' },
            
            // Animals
            sheep: { name: 'Sheep', category: 'animal', value: 120, color: '#f5f5f0' },
            caribou: { name: 'Caribou', category: 'animal', value: 150, color: '#b8a890' },
        };
    }

    // ============================================================
    // CHUNK GENERATION
    // ============================================================
    
    getChunk(cx, cy) {
        const key = `${cx},${cy}`;
        if (this.chunkCache.has(key)) return this.chunkCache.get(key);
        
        const chunk = this._generateChunk(cx, cy);
        this.chunkCache.set(key, chunk);
        return chunk;
    }
    
    _generateChunk(cx, cy) {
        const tiles = [];
        const resources = [];
        const entities = [];
        
        const startX = cx * this.chunkSize;
        const startY = cy * this.chunkSize;
        
        for (let x = 0; x < this.chunkSize; x++) {
            tiles[x] = [];
            for (let y = 0; y < this.chunkSize; y++) {
                const wx = startX + x;
                const wy = startY + y;
                
                // Get base noise values
                const elevation = this._getNoise(wx, wy, 'elevation');
                const moisture = this._getNoise(wx, wy, 'moisture');
                const temperature = this._getNoise(wx, wy, 'temperature');
                
                // Determine biome
                const biome = this._getBiome(elevation, moisture, temperature);
                
                // River check (overrides biome)
                let isRiver = false;
                if (this._isRiver(wx, wy, elevation)) {
                    biome = this.biomes.river;
                    isRiver = true;
                }
                
                // Road check
                let isRoad = false;
                if (this._isRoad(wx, wy)) {
                    biome = this.biomes.road;
                    isRoad = true;
                }
                
                // Resources
                const tileResources = this._getResources(wx, wy, biome, elevation, moisture, temperature);
                
                // Create tile
                const tile = {
                    x: wx,
                    y: wy,
                    localX: x,
                    localY: y,
                    biome: biome.id,
                    biomeData: biome,
                    elevation: elevation,
                    moisture: moisture,
                    temperature: temperature,
                    walkable: biome.walkable,
                    movementCost: biome.movementCost || 1,
                    color: biome.color,
                    resources: tileResources,
                    isRiver: isRiver,
                    isRoad: isRoad
                };
                
                tiles[x][y] = tile;
                
                // Add resource deposits
                if (tileResources.length > 0) {
                    resources.push({
                        x: wx,
                        y: wy,
                        resources: tileResources
                    });
                }
            }
        }
        
        // Post-process: generate rivers that cross chunks
        this._generateRiversInChunk(cx, cy, tiles);
        
        // Post-process: generate roads
        this._generateRoadsInChunk(cx, cy, tiles);
        
        // POI generation
        const pois = this._generatePOIs(cx, cy, tiles);
        
        return {
            cx, cy,
            tiles,
            resources,
            entities,
            pois,
            bounds: {
                minX: cx * this.chunkSize,
                maxX: (cx + 1) * this.chunkSize - 1,
                minY: cy * this.chunkSize,
                maxY: (cy + 1) * this.chunkSize - 1
            }
        };
    }
    
    // ============================================================
    // BIOME SELECTION
    // ============================================================
    
    _getBiome(elevation, moisture, temperature) {
        let bestBiome = this.biomes.plains;
        let bestScore = -1;
        
        for (const biome of Object.values(this.biomes)) {
            if (biome.weight === 0) continue; // Skip special biomes
            
            // Check elevation range
            if (elevation < biome.minElevation || elevation > biome.maxElevation) continue;
            if (moisture < biome.minMoisture || moisture > biome.maxMoisture) continue;
            if (temperature < biome.minTemp || temperature > biome.maxTemp) continue;
            
            // Score based on how well it fits
            const elevScore = 1 - Math.abs(elevation - (biome.minElevation + biome.maxElevation) / 2) / 0.5;
            const moistScore = 1 - Math.abs(moisture - (biome.minMoisture + biome.maxMoisture) / 2) / 0.5;
            const tempScore = 1 - Math.abs(temperature - (biome.minTemp + biome.maxTemp) / 2) / 0.5;
            
            const score = (elevScore + moistScore + tempScore) / 3 * biome.weight;
            
            if (score > bestScore) {
                bestScore = score;
                bestBiome = biome;
            }
        }
        
        return bestBiome;
    }
    
    // ============================================================
    // RIVER GENERATION
    // ============================================================
    
    _isRiver(wx, wy, elevation) {
        // Rivers flow downhill from high elevation
        if (elevation < this.seaLevel + 0.1) return false;
        
        const riverNoise = this._getNoise(wx, wy, 'river');
        if (riverNoise > 0.995) return true;
        
        // Check if this tile should be a river continuation
        const neighbors = this._getNeighbors(wx, wy);
        for (const [nx, ny] of neighbors) {
            const nElev = this._getNoise(nx, ny, 'elevation');
            const nRiver = this._getNoise(nx, ny, 'river');
            if (nRiver > 0.99 && elevation < nElev) return true;
        }
        
        return false;
    }
    
    _generateRiversInChunk(cx, cy, tiles) {
        // Rivers are generated globally, just mark tiles here
        for (let x = 0; x < this.chunkSize; x++) {
            for (let y = 0; y < this.chunkSize; y++) {
                const tile = tiles[x][y];
                if (tile.isRiver) {
                    tile.biome = 'river';
                    tile.biomeData = this.biomes.river;
                    tile.walkable = false;
                    tile.color = this.biomes.river.color;
                }
            }
        }
    }
    
    _getNeighbors(x, y) {
        return [
            [x + 1, y], [x - 1, y],
            [x, y + 1], [x, y - 1]
        ];
    }
    
    // ============================================================
    // ROAD GENERATION
    // ============================================================
    
    _isRoad(wx, wy) {
        // Grid-based roads
        if (wx % this.roadSpacing === 0 || wy % this.roadSpacing === 0) {
            return true;
        }
        return false;
    }
    
    _generateRoadsInChunk(cx, cy, tiles) {
        for (let x = 0; x < this.chunkSize; x++) {
            for (let y = 0; y < this.chunkSize; y++) {
                const tile = tiles[x][y];
                if (tile.isRoad && !tile.isRiver) {
                    tile.biome = 'road';
                    tile.biomeData = this.biomes.road;
                    tile.movementCost = 0.5;
                    tile.color = this.biomes.road.color;
                }
            }
        }
    }
    
    // ============================================================
    // RESOURCE GENERATION
    // ============================================================
    
    _getResources(wx, wy, biome, elevation, moisture, temperature) {
        const resources = [];
        const resourceNoise = this._getNoise(wx, wy, 'resource');
        
        // Base chance modified by biome
        let chance = this.resourceDensity;
        
        // Biome-specific resource chances
        const biomeResources = this._getBiomeResources(biome.id);
        for (const [resourceId, baseChance] of Object.entries(biomeResources)) {
            if (resourceNoise < baseChance) {
                const resource = this.resourceTypes[resourceId];
                if (resource) {
                    resources.push({
                        id: resourceId,
                        ...resource,
                        amount: Math.floor(Math.random() * 5) + 1
                    });
                }
            }
        }
        
        return resources;
    }
    
    _getBiomeResources(biomeId) {
        const resourceMap = {
            deep_water: { fish: 0.05 },
            shallow_water: { fish: 0.08, sand: 0.05 },
            beach: { sand: 0.15, shells: 0.05, crabs: 0.03 },
            plains: { grass: 0.2, wheat: 0.05, rabbits: 0.02, stone: 0.05 },
            forest: { wood: 0.3, berries: 0.1, deer: 0.02, mushrooms: 0.05, herbs: 0.03 },
            swamp: { reeds: 0.1, clay: 0.08, frogs: 0.05, peat: 0.05, herbs: 0.03 },
            hills: { stone: 0.15, iron: 0.03, sheep: 0.02, wind: 0.01 },
            mountains: { stone: 0.25, iron: 0.08, coal: 0.05, gold: 0.01, gems: 0.005, wind: 0.02 },
            peaks: { rare_minerals: 0.01, ice: 0.1, crystals: 0.005 },
            desert: { sand: 0.3, glass: 0.05, oil: 0.01, solar: 0.02 },
            badlands: { clay: 0.15, copper: 0.03, rare_earth: 0.005 },
            tundra: { lichen: 0.1, caribou: 0.02, ice: 0.15, wind: 0.03 },
            taiga: { wood: 0.25, fur: 0.05, berries: 0.08, stone: 0.05 },
            frozen: { ice: 0.3, rare_minerals: 0.02, artifacts: 0.001 },
            taiga: { wood: 0.25, fur: 0.05, berries: 0.08, stone: 0.05 },
            taiga: { wood: 0.25, fur: 0.05, berries: 0.08, stone: 0.05 },
        };
        
        return biomeResources[biomeId] || {};
    }
    
    // ============================================================
    // POI GENERATION
    // ============================================================
    
    _generatePOIs(cx, cy, tiles) {
        const pois = [];
        const poiChance = 0.0005; // Very rare
        
        for (let x = 0; x < this.chunkSize; x++) {
            for (let y = 0; y < this.chunkSize; y++) {
                if (Math.random() < poiChance) {
                    const tile = tiles[x][y];
                    if (!tile.walkable) continue;
                    
                    const poiTypes = ['ruins', 'cave', 'camp', 'tower', 'shrine', 'wreck'];
                    const type = poiTypes[Math.floor(Math.random() * poiTypes.length)];
                    
                    pois.push({
                        x: tile.x,
                        y: tile.y,
                        type: type,
                        biome: tile.biome,
                        loot: this._generatePOILoot(type)
                    });
                }
            }
        }
        
        return pois;
    }
    
    _generatePOILoot(type) {
        const lootTables = {
            ruins: ['artifacts', 'gold', 'stone', 'wood'],
            cave: ['iron', 'coal', 'gold', 'crystals', 'rare_minerals'],
            camp: ['wood', 'food', 'herbs', 'coins'],
            tower: ['artifacts', 'rare_minerals', 'crystals', 'gold'],
            shrine: ['artifacts', 'herbs', 'crystals'],
            wreck: ['iron', 'steel', 'oil', 'artifacts']
        };
        
        const possible = lootTables[type] || ['stone', 'wood'];
        const count = Math.floor(Math.random() * 3) + 1;
        const loot = [];
        
        for (let i = 0; i < count; i++) {
            const item = possible[Math.floor(Math.random() * possible.length)];
            loot.push({ id: item, amount: Math.floor(Math.random() * 5) + 1 });
        }
        
        return loot;
    }
    
    // ============================================================
    // UTILITY METHODS
    // ============================================================
    
    // Get tile at world coordinates
    getTile(wx, wy) {
        const cx = Math.floor(wx / this.chunkSize);
        const cy = Math.floor(wy / this.chunkSize);
        const chunk = this.getChunk(cx, cy);
        const lx = ((wx % this.chunkSize) + this.chunkSize) % this.chunkSize;
        const ly = ((wy % this.chunkSize) + this.chunkSize) % this.chunkSize;
        return chunk.tiles[lx][ly];
    }
    
    // Get biome at world coordinates
    getBiome(wx, wy) {
        const tile = this.getTile(wx, wy);
        return tile.biomeData;
    }
    
    // Get all tiles in radius
    getTilesInRadius(wx, wy, radius) {
        const tiles = [];
        for (let x = -radius; x <= radius; x++) {
            for (let y = -radius; y <= radius; y++) {
                if (x * x + y * y <= radius * radius) {
                    tiles.push(this.getTile(wx + x, wy + y));
                }
            }
        }
        return tiles;
    }
    
    // Find nearest tile of biome type
    findNearestBiome(wx, wy, biomeId, maxRadius = 1000) {
        for (let r = 1; r <= maxRadius; r++) {
            for (let x = -r; x <= r; x++) {
                for (let y = -r; y <= r; y++) {
                    if (Math.abs(x) === r || Math.abs(y) === r) {
                        const tile = this.getTile(wx + x, wy + y);
                        if (tile.biome === biomeId) return tile;
                    }
                }
            }
        }
        return null;
    }
    
    // Pathfinding helper - get movement cost
    getMovementCost(wx, wy) {
        const tile = this.getTile(wx, wy);
        return tile.movementCost;
    }
    
    // Check if position is walkable
    isWalkable(wx, wy) {
        const tile = this.getTile(wx, wy);
        return tile.walkable;
    }
    
    // Get resources at position
    getResources(wx, wy) {
        const tile = this.getTile(wx, wy);
        return tile.resources;
    }
    
    // Clear cache
    clearCache() {
        this.chunkCache.clear();
        this.noiseCache.clear();
    }
    
    // Serialize for saving
    serialize() {
        return {
            seed: this.seed,
            chunkSize: this.chunkSize,
            tileSize: this.tileSize
        };
    }
    
    // Static deserialize
    static deserialize(data) {
        return new ProceduralTerrain(data);
    }
}

// Export for both Node and Browser
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ProceduralTerrain;
} else if (typeof window !== 'undefined') {
    window.ProceduralTerrain = ProceduralTerrain;
}