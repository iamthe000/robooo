if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js');
}

let scene, camera, renderer, controls;
    let ghostMesh;
    let robotGroup; 
    let cubes = []; 
    let blockMap = new Map(); // Optimization: Key "x,y,z" -> Mesh
    let instancedMesh;
    let raycaster, mouse;
    let isBattleMode = false;
    let isViewMode = false;
    let bullets = [];
    let particles = [];
    let stars, dust, gridHelper, buildGuides;
    let ambLight, dirLight;
    let enemies = [];
    let enemyRobotLayout = null;
    let spawnTimer = 0;
    let playerHP = 100;

    
    let currentBlockType = 'normal';
    let currentBlockColor = 0x00ccff;

    
    let inputVector = { x: 0, y: 0 };
    let keys = {};
    let isBoosting = false;
    let velocity = new THREE.Vector3();
    let currentAngularVelocity = new THREE.Vector3();
    let shakeIntensity = 0;

    // Gamepad state
    let gamepadVector = { x: 0, y: 0 };
    let gamepadRightVector = { x: 0, y: 0 }; // Right Stick for Camera
    let isGamepadBoosting = false;
    let prevGamepadButtons = [];

    // Weapon Stats & State
    const WEAPON_STATS = {
        normal: { fireDelay: 15, maxAmmo: 50, reloadTime: 120 }, // Slower fire, larger mag
        triple: { fireDelay: 5, maxAmmo: 25, reloadTime: 90 },    // Fast fire, smaller mag (frequent reload)
        missile: { fireDelay: 30, maxAmmo: 1, reloadTime: 1 }, // Reload is per-block
        cannon: { fireDelay: 20, maxAmmo: 3, reloadTime: 300 }, // Long reload, limited ammo
        interceptor: { fireDelay: 4, maxAmmo: 25, reloadTime: 90 }, // Fast fire, same ammo as triple
        wave: { fireDelay: 600, maxAmmo: 1, reloadTime: 600, chargeTime: 120, duration: 60 } // Decisive weapon
    };

    let weaponState = {
        normal: { cooldown: 0, ammo: 50, reloadTimer: 0 },
        triple: { cooldown: 0, ammo: 25, reloadTimer: 0 },
        missile: { cooldown: 0, ammo: 1, reloadTimer: 0 },
        cannon: { cooldown: 0, ammo: 3, reloads: [0, 0, 0] },
        interceptor: { cooldown: 0, ammo: 25, reloadTimer: 0 },
        wave: { cooldown: 0, ammo: 1, reloadTimer: 0 }
    };
    
    let inputState = {
        fireNormal: false,
        fireTriple: false,
        fireMissile: false,
        fireWave: false,
        fireAll: false
    };
    
    let cannonInput = {
        pressTime: 0,
        isHolding: false,
        volleyActive: false,
        volleyQueue: 0,
        volleyTimer: 0
    };

    let gamepadFireState = {
        normal: false,
        triple: false,
        missile: false,
        all: false
    };

    const DIFFICULTY_SETTINGS = {
        easy: { maxEnemies: 3, spawnRate: 300, fireInterval: 200, enemyType: 'easy' },
        normal: { maxEnemies: 5, spawnRate: 200, fireInterval: 150, enemyType: 'normal' },
        hard: { maxEnemies: 10, spawnRate: 60, fireInterval: 50, enemyType: 'hard' }
    };

    let currentDifficulty = DIFFICULTY_SETTINGS.normal;

    const GRAPHICS_PROFILES = {
        lite: { particleMult: 0.1, lifeMult: 0.5, dustCount: 100, trailSkip: 5, explosionScale: 0.5, bloom: false, pixelRatio: 0.75 },
        low: { particleMult: 0.3, lifeMult: 0.5, dustCount: 200, trailSkip: 3, explosionScale: 0.5, bloom: false },
        normal: { particleMult: 1.0, lifeMult: 1.0, dustCount: 1000, trailSkip: 1, explosionScale: 1.0, bloom: false },
        high: { particleMult: 2.0, lifeMult: 1.2, dustCount: 2500, trailSkip: 0, explosionScale: 1.5, bloom: true, bloomStrength: 1.0, bloomRadius: 0.2 },
        pro: { particleMult: 2.5, lifeMult: 1.5, dustCount: 3500, trailSkip: 0, explosionScale: 2.0, bloom: true, bloomStrength: 1.8, bloomRadius: 0.5 }
    };
    let currentGraphics = GRAPHICS_PROFILES[localStorage.getItem('graphicsProfile')] || GRAPHICS_PROFILES.normal;
    let frameCount = 0;

    // HUD Variables
    let sceneHUD, cameraHUD;
    let monitorGroup, monitorCubes = [];

    // Post-processing
    let composer, bloomPass;
    
    // Shared geometries/materials. Identical shapes used to be re-created for
    // every block, enemy, HUD cube and bullet, and bullet geometry/material
    // was never disposed. Sharing them changes neither appearance nor
    // behaviour; per-cube materials stay separate because hit flashes and
    // damage colours mutate them.
    const CUBE_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
    const CUBE_EDGES_GEOMETRY = new THREE.EdgesGeometry(CUBE_GEOMETRY);
    const EDGE_MATERIAL = new THREE.LineBasicMaterial({ color: 0x000000, linewidth: 2 });
    const MONITOR_EDGE_MATERIAL = new THREE.LineBasicMaterial({ color: 0x000000, linewidth: 1 });
    const ENGINE_CONE_GEOMETRY = new THREE.ConeGeometry(0.3, 0.5, 8);
    const ENGINE_CONE_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x222222 });
    const TURRET_BARREL_GEOMETRY = new THREE.CylinderGeometry(0.1, 0.1, 0.8, 8);
    const STEEL_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.8 });
    const TRIPLE_BARREL_GEOMETRY = new THREE.CylinderGeometry(0.08, 0.08, 0.8, 8);
    const CANNON_HOUSING_GEOMETRY = new THREE.BoxGeometry(0.8, 0.5, 0.8);
    const CANNON_HOUSING_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.7, roughness: 0.4 });
    const CANNON_BARREL_GEOMETRY = new THREE.CylinderGeometry(0.12, 0.12, 1.4, 16);
    const BLACK_METAL_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.9, roughness: 0.2 });
    const CANNON_SLEEVE_GEOMETRY = new THREE.CylinderGeometry(0.16, 0.16, 0.4, 16);
    const MISSILE_POD_GEOMETRY = new THREE.BoxGeometry(0.6, 0.6, 0.8);
    const MISSILE_POD_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.6, roughness: 0.4 });
    const MISSILE_TUBE_GEOMETRY = new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8);
    const MISSILE_TUBE_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const WAVE_BARREL_GEOMETRY = new THREE.CylinderGeometry(0.35, 0.35, 1.4, 8);
    const WAVE_RING_GEOMETRY = new THREE.CylinderGeometry(0.36, 0.36, 0.05, 8);
    const WAVE_RING_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x00ffff });
    const WAVE_HOUSING_GEOMETRY = new THREE.BoxGeometry(0.8, 0.6, 0.8);
    const WAVE_HOUSING_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x004444, metalness: 0.6, roughness: 0.4 });
    const INTERCEPTOR_BASE_GEOMETRY = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 8);
    const INTERCEPTOR_BASE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x334433, metalness: 0.6 });
    const INTERCEPTOR_DOME_GEOMETRY = new THREE.SphereGeometry(0.25, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const INTERCEPTOR_DOME_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x00ffaa, emissive: 0x004422, roughness: 0.2, metalness: 0.8 });
    const INTERCEPTOR_BARREL_GEOMETRY = new THREE.CylinderGeometry(0.04, 0.04, 0.6, 6);
    const INTERCEPTOR_BARREL_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x111111 });
    // Bullets are tiny on screen, so the default sphere tessellation (32x16)
    // was far denser than needed; 8x6 is visually indistinguishable here.
    const BULLET_GEOMETRY = new THREE.SphereGeometry(0.3, 8, 6);
    const TRIPLE_BULLET_GEOMETRY = new THREE.SphereGeometry(0.2, 8, 6);
    const CANNON_SHELL_GEOMETRY = new THREE.SphereGeometry(0.35, 8, 8);
    const MISSILE_GEOMETRY = new THREE.BoxGeometry(0.2, 0.2, 0.6);
    const INTERCEPTOR_BULLET_GEOMETRY = new THREE.SphereGeometry(0.15, 4, 4);
    const bulletMaterials = {};
    function bulletMaterial(color) {
        if (!bulletMaterials[color]) {
            bulletMaterials[color] = new THREE.MeshBasicMaterial({ color: color });
        }
        return bulletMaterials[color];
    }
    // Dead particles are pooled and reused instead of allocating a new
    // mesh/material for every spark, smoke puff and explosion fragment.
    let particlePool = [];
    let lastAmmoHtml = '';
    let lastWaveStyleKey = '';

    // Bloom post-processing is only used by the HIGH/PRO graphics profiles
    // in battle, so its scripts load on demand instead of on every visit.
    // Until they arrive, rendering falls back to the plain renderer (the
    // render path already checks for composer), then bloom takes over.
    const BLOOM_SCRIPT_URLS = [
        'https://unpkg.com/three@0.128.0/examples/js/shaders/CopyShader.js',
        'https://unpkg.com/three@0.128.0/examples/js/shaders/LuminosityHighPassShader.js',
        'https://unpkg.com/three@0.128.0/examples/js/postprocessing/EffectComposer.js',
        'https://unpkg.com/three@0.128.0/examples/js/postprocessing/RenderPass.js',
        'https://unpkg.com/three@0.128.0/examples/js/postprocessing/ShaderPass.js',
        'https://unpkg.com/three@0.128.0/examples/js/postprocessing/UnrealBloomPass.js'
    ];
    let bloomScriptsPromise = null;
    function ensureBloomComposer() {
        if (composer || bloomScriptsPromise) return;
        bloomScriptsPromise = BLOOM_SCRIPT_URLS.reduce((chain, url) => chain.then(() => new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = url;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
        })), Promise.resolve()).then(() => {
            const renderScene = new THREE.RenderPass(scene, camera);
            bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.5, 0.4, 0.85);
            bloomPass.threshold = 0.5; // Only glow if color > 0.5
            bloomPass.strength = 1.5;
            bloomPass.radius = 0.4;
            composer = new THREE.EffectComposer(renderer);
            composer.addPass(renderScene);
            composer.addPass(bloomPass);
        }).catch(e => {
            console.error('Bloom load failed:', e);
            bloomScriptsPromise = null;
        });
    }

    init();
    animate();

    function optimizeForBattle() {
        const candidates = cubes.filter(c => 
            !c.userData.isDead && 
            (c.userData.type === 'normal' || c.userData.type === 'armor')
        );
        
        if (candidates.length === 0) return;
        
        const material = new THREE.MeshStandardMaterial({
            roughness: 0.3, metalness: 0.5
        });

        instancedMesh = new THREE.InstancedMesh(CUBE_GEOMETRY, material, candidates.length);
        instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); 
        
        const dummy = new THREE.Object3D();
        const color = new THREE.Color();
        
        candidates.forEach((c, i) => {
            dummy.position.copy(c.position);
            dummy.quaternion.copy(c.quaternion);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            
            instancedMesh.setMatrixAt(i, dummy.matrix);
            instancedMesh.setColorAt(i, color.setHex(c.userData.origColor));
            
            c.visible = false;
            c.userData.instanceId = i;
            c.userData.isInstanced = true;
        });
        
        instancedMesh.instanceMatrix.needsUpdate = true;
        instancedMesh.instanceColor.needsUpdate = true;
        
        robotGroup.add(instancedMesh);
    }

    function cleanupBattleOptimization() {
        if (instancedMesh) {
            robotGroup.remove(instancedMesh);
            instancedMesh.dispose();
            instancedMesh = null;
        }
        
        cubes.forEach(c => {
            c.visible = !c.userData.isDead; 
            c.userData.isInstanced = false;
            delete c.userData.instanceId;
        });
    }

    function deinstanceBlock(c) {
        if (c.userData.isInstanced && instancedMesh) {
            const i = c.userData.instanceId;
            const mat = new THREE.Matrix4().makeScale(0, 0, 0); 
            instancedMesh.setMatrixAt(i, mat);
            instancedMesh.instanceMatrix.needsUpdate = true;
            
            c.userData.isInstanced = false;
            c.visible = true;
        }
    }

    function removeEnemyBlock(enemy, index) {
        if (index < 0 || index >= enemy.cubes.length) return;
        const c = enemy.cubes[index];
        if(!c) return;
        const key = `${Math.round(c.position.x)},${Math.round(c.position.y)},${Math.round(c.position.z)}`;
        enemy.blockMap.delete(key);
        enemy.group.remove(c);
        enemy.cubes.splice(index, 1);
    }

    function init() {
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x222428); 

        camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
        camera.position.set(10, 10, 10);

        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        renderer.autoClear = false; // Allow manual clearing for HUD overlay
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, currentGraphics.pixelRatio || 2));
        renderer.setSize(window.innerWidth, window.innerHeight);
        document.getElementById('canvas-container').appendChild(renderer.domElement);

        // Bloom scripts load on demand (HIGH/PRO only); see ensureBloomComposer.
        if (currentGraphics.bloom) ensureBloomComposer();

        controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.05;
        controls.screenSpacePanning = false;
        controls.minDistance = 5;
        controls.maxDistance = 100;

        ambLight = new THREE.AmbientLight(0xffffff, 0.8);
        scene.add(ambLight);
        dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(10, 20, 10);
        scene.add(dirLight);

        createStars();
        stars.visible = false;

        createSpaceDust();
        dust.visible = false;

        gridHelper = new THREE.GridHelper(30, 30, 0x555555, 0x333333);
        gridHelper.position.y = -2; 
        scene.add(gridHelper);

        ghostMesh = new THREE.Mesh(
            CUBE_GEOMETRY,
            new THREE.MeshBasicMaterial({ color: 0x00ff00, transparent: true, opacity: 0.5 })
        );
        ghostMesh.visible = false;
        scene.add(ghostMesh);

        createBuildGuides();

        robotGroup = new THREE.Group();
        scene.add(robotGroup);
        
        addCube(0, 0, 0, 'normal', new THREE.Vector3(0,0,1)); 

        raycaster = new THREE.Raycaster();
        mouse = new THREE.Vector2();

        window.addEventListener('resize', onWindowResize, false);
        const canvas = renderer.domElement;
        canvas.addEventListener('pointerdown', onPointerDown, false);
        canvas.addEventListener('pointermove', onPointerMove, false);
        canvas.addEventListener('pointerup', onPointerUp, false);

        window.addEventListener('keydown', e => keys[e.code] = true);
        window.addEventListener('keyup', e => keys[e.code] = false);

        const graphicsSelect = document.getElementById('graphics-select');
        const savedGraphicsProfile = localStorage.getItem('graphicsProfile');
        graphicsSelect.value = savedGraphicsProfile in GRAPHICS_PROFILES ? savedGraphicsProfile : 'normal';
        graphicsSelect.addEventListener('change', (e) => {
            const profileName = e.target.value;
            currentGraphics = GRAPHICS_PROFILES[profileName] || GRAPHICS_PROFILES.normal;
            localStorage.setItem('graphicsProfile', profileName);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, currentGraphics.pixelRatio || 2));
            renderer.setSize(window.innerWidth, window.innerHeight);
            if (composer) composer.setSize(window.innerWidth, window.innerHeight);
            if (currentGraphics.bloom) ensureBloomComposer();
            createSpaceDust();
        });

        document.getElementById('mode-btn').addEventListener('click', toggleMode);
        document.getElementById('save-btn').addEventListener('click', saveRobot);
        document.getElementById('load-btn').addEventListener('click', () => document.getElementById('file-input').click());
        document.getElementById('file-input').addEventListener('change', event => loadRobot(event, false));
        document.getElementById('load-enemy-btn').addEventListener('click', () => document.getElementById('enemy-file-input').click());
        document.getElementById('enemy-file-input').addEventListener('change', event => loadRobot(event, true));
        document.getElementById('view-btn').addEventListener('click', toggleViewMode);
        document.getElementById('view-back-btn').addEventListener('click', toggleViewMode);
        
        canvas.addEventListener('contextmenu', e => e.preventDefault());

        window.addEventListener('keydown', e => {
            if(isBattleMode) return;
            if(e.target.tagName === 'INPUT') return;

            const key = e.key;
            if(key === '1') selectBlock('normal');
            if(key === '2') selectBlock('armor');
            if(key === '3') selectBlock('engine');
            if(key === '4') selectBlock('turret');
            if(key === '5') selectBlock('triple');
            if(key === '6') selectBlock('missile');
            if(key === '7') selectBlock('cannon');
            if(key === '8') selectBlock('interceptor');
            if(key === '9') selectBlock('wave');
            if(key === '0') selectBlock('delete');
        });

        setupJoystick();
        setupButtons();
        initHUD();
    }

    function initHUD() {
        sceneHUD = new THREE.Scene();
        
        // Orthographic Camera for Schematic View
        // View size 20x20 units, centered
        const aspect = 1; // Square HUD
        const frustumSize = 20;
        cameraHUD = new THREE.OrthographicCamera(
            frustumSize * aspect / -2, 
            frustumSize * aspect / 2, 
            frustumSize / 2, 
            frustumSize / -2, 
            1, 
            1000
        );
        cameraHUD.position.set(20, 20, 20); // Isometric-ish view
        cameraHUD.lookAt(0, 0, 0);

        // Lights for HUD
        const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
        sceneHUD.add(ambientLight);
        
        monitorGroup = new THREE.Group();
        sceneHUD.add(monitorGroup);
    }

    function createMonitorShip() {
        // Clear previous monitor
        while(monitorGroup.children.length > 0){
            const old = monitorGroup.children[0];
            monitorGroup.remove(old);
            if (old.material) old.material.dispose();
        }
        monitorCubes = [];

        // Create simplified clone of the ship
        // We use BasicMaterial for clear visibility of damage states
        cubes.forEach(c => {
            const material = new THREE.MeshBasicMaterial({ 
                color: 0x00ffff, // Default healthy color (Cyan)
                wireframe: false,
                transparent: true,
                opacity: 0.8
            });
            
            const mCube = new THREE.Mesh(CUBE_GEOMETRY, material);
            mCube.position.copy(c.position);
            mCube.quaternion.copy(c.quaternion); // Match rotation for turrets/engines if we add shape details later
            
            // Store reference to the real cube
            mCube.userData = { 
                origCube: c,
                lastState: 'healthy' 
            };
            
            // Add edges for definition
            const line = new THREE.LineSegments(CUBE_EDGES_GEOMETRY, MONITOR_EDGE_MATERIAL);
            mCube.add(line);

            monitorGroup.add(mCube);
            monitorCubes.push(mCube);
        });

        // Reset rotation
        monitorGroup.rotation.set(0, 0, 0);
    }

    function updateMonitor() {
        if (!monitorGroup) return;
        
        // Auto rotate
        monitorGroup.rotation.y += 0.01;

        monitorCubes.forEach(mCube => {
            const orig = mCube.userData.origCube;
            if (!orig) return;

            const hp = orig.userData.hp;
            const maxHp = orig.userData.maxHp;
            const isDead = orig.userData.isDead;

            // State management for efficiency
            let state = 'healthy';
            if (isDead) state = 'dead';
            else if (hp < maxHp) state = 'damaged';

            if (state !== mCube.userData.lastState || state === 'damaged') {
                mCube.userData.lastState = state;
                
                if (isDead) {
                    mCube.material.color.setHex(0x555555); // Dark Grey for lost parts
                    mCube.material.opacity = 0.2;
                    mCube.material.wireframe = true;
                } else {
                    mCube.material.wireframe = false;
                    mCube.material.opacity = 0.8;
                    
                    if (state === 'healthy') {
                        mCube.material.color.setHex(0x00ffff);
                    } else {
                        // Color lerp logic
                        // Green(00ff00) -> Yellow(ffff00) -> Red(ff0000)
                        const ratio = hp / maxHp;
                        const r = Math.min(1, 2 * (1 - ratio));
                        const g = Math.min(1, 2 * ratio);
                        mCube.material.color.setRGB(r, g, 0);
                    }
                }
            }
        });
    }

    function createStars() {
        stars = new THREE.Group();
        
        // Background layer (smaller, denser)
        const bgGeo = new THREE.BufferGeometry();
        const bgCount = 15000;
        const bgPos = new Float32Array(bgCount * 3);
        for(let i=0; i<bgCount*3; i++) {
            bgPos[i] = (Math.random() - 0.5) * 3000; 
        }
        bgGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
        const bgMat = new THREE.PointsMaterial({color: 0xaaaaaa, size: 0.3, transparent: true, opacity: 0.8});
        const bgStars = new THREE.Points(bgGeo, bgMat);
        stars.add(bgStars);

        // Foreground layer (larger, brighter, fewer)
        const fgGeo = new THREE.BufferGeometry();
        const fgCount = 2000;
        const fgPos = new Float32Array(fgCount * 3);
        for(let i=0; i<fgCount*3; i++) {
            fgPos[i] = (Math.random() - 0.5) * 3000;
        }
        fgGeo.setAttribute('position', new THREE.BufferAttribute(fgPos, 3));
        const fgMat = new THREE.PointsMaterial({color: 0xffffff, size: 0.6, transparent: true, opacity: 0.9});
        const fgStars = new THREE.Points(fgGeo, fgMat);
        stars.add(fgStars);

        scene.add(stars);
    }

    function createSpaceDust() {
        if (dust) {
            scene.remove(dust);
            dust.geometry.dispose();
            dust.material.dispose();
        }
        const dustGeo = new THREE.BufferGeometry();
        const dustCount = currentGraphics.dustCount;
        const dustPos = new Float32Array(dustCount * 3);
        
        for(let i=0; i<dustCount*3; i+=3) {
            dustPos[i] = (Math.random() - 0.5) * 100;
            dustPos[i+1] = (Math.random() - 0.5) * 100;
            dustPos[i+2] = (Math.random() - 0.5) * 100;
        }
        
        dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
        const dustMat = new THREE.PointsMaterial({
            color: 0xffffff, 
            size: 0.1, 
            transparent: true, 
            opacity: 0.8
        });
        
        dust = new THREE.Points(dustGeo, dustMat);
        scene.add(dust);
    }

    function createBuildGuides() {
        buildGuides = new THREE.Group();
        
        // Front Guide (Z-)
        const frontCanvas = document.createElement('canvas');
        frontCanvas.width = 256;
        frontCanvas.height = 128;
        const fCtx = frontCanvas.getContext('2d');
        fCtx.clearRect(0,0, 256, 128);
        
        fCtx.fillStyle = '#00ccff'; // Cyan
        fCtx.font = 'bold 40px Arial';
        fCtx.textAlign = 'center';
        fCtx.textBaseline = 'middle';
        fCtx.fillText("FRONT", 128, 100);
        
        // Arrow pointing UP (Forward in 3D when rotated)
        fCtx.beginPath();
        fCtx.moveTo(128, 20); // Tip
        fCtx.lineTo(168, 60);
        fCtx.lineTo(148, 60);
        fCtx.lineTo(148, 80); 
        fCtx.lineTo(108, 80);
        fCtx.lineTo(108, 60);
        fCtx.lineTo(88, 60);
        fCtx.closePath();
        fCtx.fill();
        
        const frontTex = new THREE.CanvasTexture(frontCanvas);
        const frontMat = new THREE.MeshBasicMaterial({ map: frontTex, transparent: true, side: THREE.DoubleSide, opacity: 0.6 });
        const frontPlane = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), frontMat);
        frontPlane.rotation.x = -Math.PI / 2;
        frontPlane.position.set(0, -1.9, -10);
        buildGuides.add(frontPlane);

        // Back Guide (Z+)
        const backCanvas = document.createElement('canvas');
        backCanvas.width = 256;
        backCanvas.height = 128;
        const bCtx = backCanvas.getContext('2d');
        bCtx.clearRect(0,0, 256, 128);
        
        bCtx.fillStyle = '#ff4400'; // Orange
        bCtx.font = 'bold 40px Arial';
        bCtx.textAlign = 'center';
        bCtx.textBaseline = 'middle';
        bCtx.fillText("BACK", 128, 28); 
        
        // Arrow pointing DOWN (Backward)
        bCtx.beginPath();
        bCtx.moveTo(128, 108); // Tip
        bCtx.lineTo(168, 68);
        bCtx.lineTo(148, 68);
        bCtx.lineTo(148, 48);
        bCtx.lineTo(108, 48);
        bCtx.lineTo(108, 68);
        bCtx.lineTo(88, 68);
        bCtx.closePath();
        bCtx.fill();

        const backTex = new THREE.CanvasTexture(backCanvas);
        const backMat = new THREE.MeshBasicMaterial({ map: backTex, transparent: true, side: THREE.DoubleSide, opacity: 0.6 });
        const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), backMat);
        backPlane.rotation.x = -Math.PI / 2;
        backPlane.position.set(0, -1.9, 10);
        buildGuides.add(backPlane);

        scene.add(buildGuides);
    }

    const BLOCK_TYPES = ['normal', 'armor', 'engine', 'turret', 'triple', 'missile', 'cannon', 'interceptor', 'core', 'wave'];
    const PARTICLE_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
    const DIR_VECTORS = [
        {id: 0, x: 0, y: 1, z: 0}, // UP
        {id: 1, x: 0, y: -1, z: 0}, // DOWN
        {id: 2, x: 1, y: 0, z: 0}, // RIGHT
        {id: 3, x: -1, y: 0, z: 0}, // LEFT
        {id: 4, x: 0, y: 0, z: 1}, // BACK (Z+)
        {id: 5, x: 0, y: 0, z: -1} // FRONT (Z-)
    ];

    const DIR_NAMES = ["UP", "DOWN", "RIGHT", "LEFT", "BACK", "FRONT"];

    function getDirString(vec) {
        const id = getDirId(vec);
        return DIR_NAMES[id] || "UP";
    }

    function getVecFromDirString(str) {
        const idx = DIR_NAMES.indexOf(str);
        if (idx !== -1) return getDirVec(idx);
        return new THREE.Vector3(0, 1, 0);
    }

    function intToHexString(intVal) {
        return '#' + ('000000' + intVal.toString(16)).slice(-6).toUpperCase();
    }

    function hexStringToInt(str) {
        if (!str) return 0xFFFFFF;
        if (typeof str === 'number') return str; // Handle potential number input
        return parseInt(str.replace(/^#/, ''), 16);
    }

    function getDirId(vec) {
        let best = 0;
        let maxDot = -Infinity;
        // Handle both {x,y,z} and THREE.Vector3
        const v = {x: vec.x, y: vec.y, z: vec.z};
        // Normalize roughly
        const len = Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z);
        if (len > 0) { v.x/=len; v.y/=len; v.z/=len; }
        
        for(let i=0; i<DIR_VECTORS.length; i++) {
            const d = DIR_VECTORS[i];
            const dot = v.x*d.x + v.y*d.y + v.z*d.z;
            if(dot > maxDot) {
                maxDot = dot;
                best = i;
            }
        }
        return best;
    }

    function getDirVec(id) {
        const d = DIR_VECTORS[id] || DIR_VECTORS[0];
        return new THREE.Vector3(d.x, d.y, d.z);
    }

    // --- SVR Custom Format Logic ---
    function generateSVR(robotData) {
        let lines = [];
        lines.push("[SVR_HEADER]");
        lines.push("VERSION=3.0");
        lines.push("");
        
        lines.push("[PALETTE]");
        // palette is dict {id: hex}
        for (const [id, hex] of Object.entries(robotData.palette)) {
            lines.push(`${id}=${hex}`);
        }
        lines.push("");
        
        lines.push("[LAYOUT]");
        lines.push("# TYPE X Y Z COLOR_ID [DIR]");
        
        // robotData.layout is { type: [blocks...] }
        for (const [type, blocks] of Object.entries(robotData.layout)) {
            blocks.forEach(b => {
                let line = `${type.toUpperCase()} ${b.x} ${b.y} ${b.z} ${b.color}`;
                if (b.dir) {
                    line += ` ${b.dir}`;
                }
                lines.push(line);
            });
        }
        
        return lines.join("\n");
    }

    function parseSVR(text) {
        const lines = text.split(/\r?\n/);
        let section = null;
        
        const palette = {};
        const layout = {};
        
        for (let line of lines) {
            line = line.trim();
            if (!line || line.startsWith("#")) continue;
            
            if (line.startsWith("[")) {
                section = line.slice(1, -1);
                continue;
            }
            
            if (section === "PALETTE") {
                // id=hex
                const parts = line.split("=");
                if (parts.length === 2) {
                    palette[parts[0].trim()] = parts[1].trim();
                }
            } else if (section === "LAYOUT") {
                // TYPE X Y Z COLOR_ID [DIR]
                // Space separated
                const parts = line.split(/\s+/);
                if (parts.length >= 5) {
                    const type = parts[0].toLowerCase();
                    const x = parseInt(parts[1]);
                    const y = parseInt(parts[2]);
                    const z = parseInt(parts[3]);
                    const colorId = parts[4];
                    const dir = parts.length > 5 ? parts[5] : undefined;
                    
                    if (!layout[type]) layout[type] = [];
                    layout[type].push({x, y, z, color: colorId, dir});
                }
            }
        }
        
        return { palette, layout };
    }

    function encodeRobot(cubesData) { 
        // Header: SVRB (4) + Version (1) = 5 bytes
        // Block: Pos(6) + Type(1) + Dir(1) + Color(3) = 11 bytes
        const buffer = new ArrayBuffer(5 + cubesData.length * 11);
        const view = new DataView(buffer);
        let offset = 0;
        
        // Magic "SVRB"
        view.setUint8(offset++, 83); 
        view.setUint8(offset++, 86); 
        view.setUint8(offset++, 82); 
        view.setUint8(offset++, 66); 
        
        // Version
        view.setUint8(offset++, 1);
        
        cubesData.forEach(c => {
            // Pos (Int16)
            view.setInt16(offset, c.x, true); offset += 2;
            view.setInt16(offset, c.y, true); offset += 2;
            view.setInt16(offset, c.z, true); offset += 2;
            
            // Type
            let typeIdx = BLOCK_TYPES.indexOf(c.type);
            if(typeIdx === -1) typeIdx = 0;
            view.setUint8(offset++, typeIdx);
            
            // Dir
            const dirObj = c.dir || {x:0, y:1, z:0};
            view.setUint8(offset++, getDirId(dirObj));
            
            // Color (Int -> RGB)
            const col = c.color || 0xFFFFFF;
            view.setUint8(offset++, (col >> 16) & 0xFF);
            view.setUint8(offset++, (col >> 8) & 0xFF);
            view.setUint8(offset++, col & 0xFF);
        });
        
        return buffer;
    }

    function decodeRobot(buffer) {
        const view = new DataView(buffer);
        let offset = 0;
        
        // Check Magic
        if (view.getUint8(0) !== 83 || view.getUint8(1) !== 86 || view.getUint8(2) !== 82 || view.getUint8(3) !== 66) {
            throw new Error("Invalid file format");
        }
        offset += 4;
        
        const version = view.getUint8(offset++);
        if (version !== 1) throw new Error("Unsupported version");
        
        const blocks = [];
        while (offset < view.byteLength) {
            const x = view.getInt16(offset, true); offset += 2;
            const y = view.getInt16(offset, true); offset += 2;
            const z = view.getInt16(offset, true); offset += 2;
            
            const typeIdx = view.getUint8(offset++);
            const type = BLOCK_TYPES[typeIdx] || 'normal';
            
            const dirIdx = view.getUint8(offset++);
            const dir = getDirVec(dirIdx); // Returns THREE.Vector3
            
            const r = view.getUint8(offset++);
            const g = view.getUint8(offset++);
            const b = view.getUint8(offset++);
            const color = (r << 16) | (g << 8) | b;
            
            blocks.push({x, y, z, type, dir, color});
        }
        
        return blocks;
    }

    function saveRobot() {
        if(isBattleMode) return;
        
        // 1. Analyze Palette
        const paletteMap = new Map(); // hex -> id
        const palette = {}; // id -> hex
        let paletteIndex = 0;
        
        // 2. Group by Type
        const layout = {};
        
        cubes.forEach(c => {
            // Palette Logic
            const hex = intToHexString(c.userData.origColor);
            let colorId;
            if (paletteMap.has(hex)) {
                colorId = paletteMap.get(hex);
            } else {
                colorId = paletteIndex.toString();
                paletteMap.set(hex, colorId);
                palette[colorId] = hex;
                paletteIndex++;
            }
            
            // Layout Logic
            const type = c.userData.type;
            if (!layout[type]) layout[type] = [];
            
            const blockData = {
                x: Math.round(c.position.x),
                y: Math.round(c.position.y),
                z: Math.round(c.position.z),
                color: colorId
            };
            
            // Optimization: Omit default direction (UP)
            const dirStr = getDirString(c.userData.direction);
            if (dirStr !== 'UP') {
                blockData.dir = dirStr;
            }
            
            layout[type].push(blockData);
        });

        const robotData = {
            palette: palette,
            layout: layout
        };

        // Save as SVR Text Format
        const svrText = generateSVR(robotData);
        const blob = new Blob([svrText], {type: "application/octet-stream"});
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "my_robot.svrobot";
        link.click();
    }

    function loadRobot(event, asEnemy = false) {
        if(isBattleMode) return;
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const buffer = e.target.result;
                let data = [];
                const view = new DataView(buffer);
                
                // Check if Binary (SVRB)
                if (buffer.byteLength > 4 && 
                    view.getUint8(0) === 83 && 
                    view.getUint8(1) === 86 && 
                    view.getUint8(2) === 82 && 
                    view.getUint8(3) === 66) {
                    
                    data = decodeRobot(buffer);
                } else {
                    const decoder = new TextDecoder("utf-8");
                    const text = decoder.decode(buffer);
                    let jsonData = null;
                    let isJson = false;

                    // Try JSON Detection
                    try {
                        if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
                            jsonData = JSON.parse(text);
                            isJson = true;
                        }
                    } catch(e) { isJson = false; }

                    if (isJson) {
                        if (Array.isArray(jsonData)) {
                            // Legacy Format (Array)
                            data = jsonData.map(d => {
                                let dirVec;
                                if (typeof d.dir === 'string') {
                                    dirVec = getVecFromDirString(d.dir);
                                } else if (d.dir && (typeof d.dir.x !== 'undefined')) {
                                    dirVec = new THREE.Vector3(d.dir.x, d.dir.y, d.dir.z);
                                } else {
                                    dirVec = new THREE.Vector3(0, 1, 0);
                                }
                                
                                let colorInt = d.color;
                                if (typeof d.color === 'string') {
                                    colorInt = hexStringToInt(d.color);
                                }
                                
                                return {
                                    x: d.x, y: d.y, z: d.z, 
                                    type: d.type, 
                                    color: colorInt,
                                    dir: dirVec
                                };
                            });
                        } else if (jsonData.layout) {
                            // New Format V2 (Palette + Layout JSON) - Kept for compatibility
                            const palette = jsonData.palette || {};
                            const layout = jsonData.layout;
                            
                            Object.keys(layout).forEach(type => {
                                const blocks = layout[type];
                                blocks.forEach(b => {
                                    let colorHex = palette[b.color] || b.color;
                                    if (colorHex === undefined) colorHex = '#FFFFFF';
                                    const colorInt = hexStringToInt(colorHex);
                                    
                                    const dirVec = b.dir ? getVecFromDirString(b.dir) : new THREE.Vector3(0, 1, 0);
                                    
                                    data.push({
                                        x: b.x, y: b.y, z: b.z,
                                        type: type,
                                        color: colorInt,
                                        dir: dirVec
                                    });
                                });
                            });
                        }
                    } else {
                        // Assume Custom SVR Text Format
                        const svrData = parseSVR(text);
                        const palette = svrData.palette || {};
                        const layout = svrData.layout || {};
                        
                        Object.keys(layout).forEach(type => {
                            const blocks = layout[type];
                            blocks.forEach(b => {
                                let colorHex = palette[b.color] || b.color;
                                if (colorHex === undefined) colorHex = '#FFFFFF';
                                const colorInt = hexStringToInt(colorHex);
                                
                                const dirVec = b.dir ? getVecFromDirString(b.dir) : new THREE.Vector3(0, 1, 0);
                                
                                data.push({
                                    x: b.x, y: b.y, z: b.z,
                                    type: type,
                                    color: colorInt,
                                    dir: dirVec
                                });
                            });
                        });
                    }
                }
                
                if (!Array.isArray(data) || data.length === 0) {
                    throw new Error("機体にブロックがありません");
                }

                // Validate the complete file before changing the current robot. A
                // malformed or unsupported file must not leave the builder empty.
                data = data.map((d, index) => {
                    const x = Number(d.x), y = Number(d.y), z = Number(d.z);
                    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
                        throw new Error(`${index + 1}個目のブロックの座標が不正です`);
                    }
                    return {
                        x, y, z,
                        type: BLOCK_TYPES.includes(d.type) ? d.type : 'normal',
                        color: Number.isFinite(d.color) ? d.color : 0xffffff,
                        dir: d.dir && d.dir.isVector3
                            ? d.dir.clone()
                            : new THREE.Vector3(Number(d.dir?.x) || 0, Number(d.dir?.y) || 1, Number(d.dir?.z) || 0)
                    };
                });

                if (asEnemy) {
                    enemyRobotLayout = data.map(d => ({
                        ...d,
                        dir: d.dir.clone(),
                        color: Number.isFinite(d.color) ? d.color : 0xff3333
                    }));
                    document.getElementById('build-msg').textContent = `敵機体を設定: ${file.name}`;
                    document.getElementById('enemy-file-input').value = '';
                    return;
                }

                for(let i=cubes.length-1; i>=0; i--) {
                    robotGroup.remove(cubes[i]);
                }
                cubes = [];

                data.forEach(d => {
                    addCube(d.x, d.y, d.z, d.type, d.dir, d.color);
                });
                
                document.getElementById('file-input').value = '';
                
            } catch (err) {
                alert("ファイルの読み込みに失敗しました: " + err.message);
                console.error(err);
                document.getElementById(asEnemy ? 'enemy-file-input' : 'file-input').value = '';
            }
        };
        reader.readAsArrayBuffer(file);
    }

    
    function toggleViewMode() {
        isViewMode = !isViewMode;
        
        const topBar = document.getElementById('top-bar');
        const paletteContainer = document.getElementById('palette-container');
        const viewUI = document.getElementById('view-ui');
        
        if (isViewMode) {
            topBar.style.display = 'none';
            paletteContainer.style.display = 'none';
            viewUI.style.display = 'block';
            
            stars.visible = true;
            dust.visible = true;
            gridHelper.visible = false;
            if(buildGuides) buildGuides.visible = false;
            ghostMesh.visible = false;
            
            scene.background = new THREE.Color(0x000000);
            
            controls.autoRotate = true;
            controls.autoRotateSpeed = 2.0;
        } else {
            topBar.style.display = 'flex';
            paletteContainer.style.display = 'flex';
            viewUI.style.display = 'none';
            
            stars.visible = false;
            dust.visible = false;
            gridHelper.visible = true;
            if(buildGuides) buildGuides.visible = true;
            
            scene.background = new THREE.Color(0x222428);
            
            controls.autoRotate = false;
        }
    }

    function toggleMode() {
        isBattleMode = !isBattleMode;
        const modeBtn = document.getElementById('mode-btn');
        const battleUI = document.getElementById('battle-ui');
        const paletteContainer = document.getElementById('palette-container');
        const saveLoadBtns = document.querySelectorAll('#save-btn, #load-btn, #view-btn');
        const diffSelect = document.getElementById('difficulty-select');
        const graphicsSelect = document.getElementById('graphics-select');
        const crosshair = document.getElementById('crosshair');

        if (isBattleMode) {
            currentDifficulty = DIFFICULTY_SETTINGS[diffSelect.value] || DIFFICULTY_SETTINGS.normal;
            
            modeBtn.innerText = "BUILD";
            modeBtn.style.borderColor = "orange";
            modeBtn.style.color = "orange";
            battleUI.style.display = 'block';
            paletteContainer.style.display = 'none';
            saveLoadBtns.forEach(b => b.style.display = 'none'); 
            diffSelect.style.display = 'none';
            graphicsSelect.style.display = 'none';
            crosshair.style.opacity = 1;

            scene.background = new THREE.Color(0x000000);
            scene.fog = new THREE.FogExp2(0x050510, 0.003);
            stars.visible = true;
            dust.visible = true;
            gridHelper.visible = false;
            if(buildGuides) buildGuides.visible = false;
            ghostMesh.visible = false;
            ambLight.intensity = 0.4;
            dirLight.intensity = 1.0;
            velocity.set(0,0,0);
            playerHP = 100;
            document.getElementById('hp-display').innerText = "HP: " + playerHP;
            spawnTimer = 0;
            spawnEnemy(0, 0, -40);
            spawnEnemy(15, 5, -50);
            spawnEnemy(-15, -5, -50);
            
            createMonitorShip();
            optimizeForBattle();
            if(controls) controls.enabled = false;
        } else {
            cleanupBattleOptimization();
            modeBtn.innerText = "BATTLE START";
            modeBtn.style.borderColor = "#00ccff";
            modeBtn.style.color = "#00ccff";
            battleUI.style.display = 'none';
            paletteContainer.style.display = 'flex';
            saveLoadBtns.forEach(b => b.style.display = 'block');
            diffSelect.style.display = 'block';
            graphicsSelect.style.display = 'block';
            crosshair.style.opacity = 0;

            scene.background = new THREE.Color(0x222428);
            scene.fog = null;
            stars.visible = false;
            dust.visible = false;
            gridHelper.visible = true;
            if(buildGuides) buildGuides.visible = true;
            ambLight.intensity = 0.8;
            dirLight.intensity = 0.8;
            
            robotGroup.position.set(0,0,0);
            robotGroup.rotation.set(0,0,0);
            
            if(controls) {
                controls.enabled = true;
                controls.reset();
            }

            bullets.forEach(b => scene.remove(b));
            bullets = [];
            enemies.forEach(e => scene.remove(e.group));
            enemies = [];
        }
    }

    function selectBlock(type) {
        currentBlockType = type;
        document.querySelectorAll('.palette-item').forEach(el => el.classList.remove('selected'));
        document.getElementById('p-' + type).classList.add('selected');
    }

    function selectColor(hex, el) {
        currentBlockColor = hex;
        document.querySelectorAll('.color-swatch').forEach(e => e.classList.remove('selected'));
        document.getElementById('color-picker').parentElement.querySelectorAll('.selected').forEach(e => e.classList.remove('selected')); // Double check cleanup
        if (el.tagName === 'DIV') {
            el.classList.add('selected');
        } else {
             // If from color picker, maybe highlight the picker or nothing
        }
    }

    function addCube(x, y, z, type, direction, colorOverride = null) {
        
        // Round to ensure integer keys for Map lookup
        const ix = Math.round(x);
        const iy = Math.round(y);
        const iz = Math.round(z);
        const key = `${ix},${iy},${iz}`;

        if(blockMap.has(key)) return;

        let color = 0x00ccff;
        let emissive = 0x000000;

        if (type === 'armor') { color = 0x888888; }
        if (type === 'engine') { color = 0xff3300; emissive = 0xff4400; }
        if (type === 'turret') { color = 0xffd700; emissive = 0x332200; }
        if (type === 'triple') { color = 0xffaa00; emissive = 0x332200; }
        if (type === 'cannon') { color = 0x444444; }
        if (type === 'interceptor') { color = 0x00ffaa; emissive = 0x00ffaa; }
        
        if (colorOverride !== null && colorOverride !== undefined) {
            color = colorOverride;
        }

        if (x===0 && y===0 && z===0) color = 0x00ff00; 

        const material = new THREE.MeshStandardMaterial({ 
            color: color, roughness: 0.3, metalness: 0.5, emissive: emissive
        });
        
        const cube = new THREE.Mesh(CUBE_GEOMETRY, material);
        cube.position.set(x, y, z);
        
        let hp = 3;
        if (type === 'armor') hp = 10;
        
        cube.userData = { 
            type: type, 
            direction: direction,
            hp: hp,
            maxHp: hp,
            isDead: false,
            respawnTimer: 0,
            origColor: color
        };

        const line = new THREE.LineSegments(CUBE_EDGES_GEOMETRY, EDGE_MATERIAL);
        cube.add(line);

        if (type === 'engine' || type === 'turret') {
            let partGeo, partMat, offsetNum;
            if(type === 'engine') {
                partGeo = ENGINE_CONE_GEOMETRY;
                partMat = ENGINE_CONE_MATERIAL;
                offsetNum = 0.3;
                cube.userData.isEngine = true;
                cube.userData.thrustDir = direction;
            } else {
                partGeo = TURRET_BARREL_GEOMETRY;
                partMat = STEEL_MATERIAL;
                offsetNum = 0.4;
                cube.userData.isTurret = true;
                cube.userData.fireDir = direction;
            }
            const part = new THREE.Mesh(partGeo, partMat);
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
            part.setRotationFromQuaternion(quaternion);
            part.position.add(direction.clone().multiplyScalar(offsetNum));
            cube.add(part);
        }

        if (type === 'triple') {
            cube.userData.isTurret = true;
            cube.userData.subType = 'triple';
            cube.userData.fireDir = direction;

            const group = new THREE.Group();
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
            group.setRotationFromQuaternion(quaternion);
            group.position.add(direction.clone().multiplyScalar(0.2)); 
            
            const partGeo = TRIPLE_BARREL_GEOMETRY;
            const partMat = STEEL_MATERIAL;
            
            const positions = [
                {x: 0, y: 0.2, z: -0.15},
                {x: -0.15, y: 0.2, z: 0.1},
                {x: 0.15, y: 0.2, z: 0.1}
            ];

            positions.forEach(pos => {
                const part = new THREE.Mesh(partGeo, partMat);
                part.position.set(pos.x, pos.y, pos.z);
                group.add(part);
            });
            cube.add(group);
        }

        if (type === 'cannon') {
            cube.userData.isTurret = true;
            cube.userData.subType = 'cannon';
            cube.userData.fireDir = direction;

            const group = new THREE.Group();
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
            group.setRotationFromQuaternion(quaternion);
            group.position.add(direction.clone().multiplyScalar(0.2)); 
            
            // Turret Housing
            const housingGeo = CANNON_HOUSING_GEOMETRY;
            const housingMat = CANNON_HOUSING_MATERIAL;
            const housing = new THREE.Mesh(housingGeo, housingMat);
            housing.position.y = 0.25;
            group.add(housing);

            // Triple Barrels
            const barrelGeo = CANNON_BARREL_GEOMETRY;
            const barrelMat = BLACK_METAL_MATERIAL;
            
            const offsets = [-0.25, 0, 0.25];
            offsets.forEach(offX => {
                const barrel = new THREE.Mesh(barrelGeo, barrelMat);
                barrel.position.set(offX, 0.7, 0); // Extend forward
                group.add(barrel);

                // Barrel Mount/Sleeve
                const sleeveGeo = CANNON_SLEEVE_GEOMETRY;
                const sleeve = new THREE.Mesh(sleeveGeo, housingMat);
                sleeve.position.set(offX, 0.4, 0);
                group.add(sleeve);
            });
            
            cube.add(group);
        }

        if (type === 'missile') {
            cube.userData.isTurret = true;
            cube.userData.subType = 'missile';
            cube.userData.fireDir = direction;
            cube.userData.reloadTimer = 0;
            cube.userData.missileReloadTime = 240; // Approx 4s (double normal reload)

            const group = new THREE.Group();
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
            group.setRotationFromQuaternion(quaternion);
            group.position.add(direction.clone().multiplyScalar(0.2)); 
            
            // Pod Body
            const podGeo = MISSILE_POD_GEOMETRY;
            const podMat = MISSILE_POD_MATERIAL;
            const pod = new THREE.Mesh(podGeo, podMat);
            group.add(pod);

            // Tubes (2x2)
            const tubeGeo = MISSILE_TUBE_GEOMETRY;
            const tubeMat = MISSILE_TUBE_MATERIAL;
            
            const offsets = [
                {x: -0.15, y: 0.15}, {x: 0.15, y: 0.15},
                {x: -0.15, y: -0.15}, {x: 0.15, y: -0.15}
            ];

            offsets.forEach(off => {
                const tube = new THREE.Mesh(tubeGeo, tubeMat);
                tube.rotation.x = Math.PI / 2;
                tube.position.set(off.x, off.y, 0.4); // Front face
                group.add(tube);
            });

            cube.add(group);
        }

        if (type === 'wave') {
            cube.userData.isTurret = true;
            cube.userData.subType = 'wave';
            cube.userData.fireDir = direction;
            
            // Beam State
            cube.userData.beamState = { phase: 'idle', timer: 0 };

            const group = new THREE.Group();
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
            group.setRotationFromQuaternion(quaternion);
            // Center group
            group.position.add(direction.clone().multiplyScalar(0.0)); 

            // Heavy Barrel
            const barrelGeo = WAVE_BARREL_GEOMETRY;
            const barrelMat = BLACK_METAL_MATERIAL;
            const barrel = new THREE.Mesh(barrelGeo, barrelMat);
            barrel.position.y = 0.2; // Stick out
            group.add(barrel);

            // Emissive Core/Rings
            const ringGeo = WAVE_RING_GEOMETRY;
            const ringMat = WAVE_RING_MATERIAL; 
            
            [-0.3, 0.0, 0.3, 0.6].forEach(y => {
                const ring = new THREE.Mesh(ringGeo, ringMat);
                ring.position.y = y;
                group.add(ring);
            });

            // Techy Housing
            const housingGeo = WAVE_HOUSING_GEOMETRY;
            const housingMat = WAVE_HOUSING_MATERIAL;
            const housing = new THREE.Mesh(housingGeo, housingMat);
            housing.position.y = -0.2;
            group.add(housing);

            cube.add(group);
        }

        if (type === 'interceptor') {
            cube.userData.isTurret = true;
            cube.userData.subType = 'interceptor';
            cube.userData.fireDir = direction;

            const group = new THREE.Group();
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
            group.setRotationFromQuaternion(quaternion);
            group.position.add(direction.clone().multiplyScalar(0.3)); 
            
            // Base
            const baseGeo = INTERCEPTOR_BASE_GEOMETRY;
            const baseMat = INTERCEPTOR_BASE_MATERIAL;
            const base = new THREE.Mesh(baseGeo, baseMat);
            group.add(base);

            // Dome/Radar
            const domeGeo = INTERCEPTOR_DOME_GEOMETRY;
            const domeMat = INTERCEPTOR_DOME_MATERIAL;
            const dome = new THREE.Mesh(domeGeo, domeMat);
            dome.position.y = 0.1;
            group.add(dome);
            
            // Small barrels (CIWS style)
            const barrelGeo = INTERCEPTOR_BARREL_GEOMETRY;
            const barrelMat = INTERCEPTOR_BARREL_MATERIAL;
            const barrel = new THREE.Mesh(barrelGeo, barrelMat);
            barrel.rotation.x = Math.PI / 4; // Angled up slightly
            barrel.position.set(0, 0.3, 0.2);
            group.add(barrel);

            cube.add(group);
        }

        robotGroup.add(cube);
        cubes.push(cube);
        blockMap.set(key, cube);
    }

    let isDragging = false;
    let startX, startY;
    let dragDist = 0;

    function onPointerDown(e) {
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        dragDist = 0;
    }

    function onPointerMove(e) {
        if (!isBattleMode && !isViewMode) updateGhostCursor(e);

        if(isDragging) {
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            dragDist += Math.abs(dx) + Math.abs(dy);
            
            if (isBattleMode) {
                 const sens = 0.005;
                 robotGroup.rotateY(-dx * sens);
                 robotGroup.rotateX(-dy * sens);
            }
            startX = e.clientX;
            startY = e.clientY;
        }
    }

    function updateGhostCursor(e) {
        mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        
        const intersects = raycaster.intersectObjects(cubes);
        if (intersects.length > 0) {
            const intersect = intersects[0];
            const face = intersect.face;
            
            if (currentBlockType === 'delete' || e.shiftKey) {
                 ghostMesh.position.copy(intersect.object.position);
                 ghostMesh.material.color.setHex(0xff0000);
                 ghostMesh.scale.set(1.05, 1.05, 1.05);
            } else {
                 ghostMesh.position.copy(intersect.object.position).add(face.normal);
                 ghostMesh.material.color.setHex(0x00ff00);
                 ghostMesh.scale.set(1, 1, 1);
            }
            ghostMesh.visible = true;
        } else {
            ghostMesh.visible = false;
        }
    }

    function onPointerUp(e) {
        isDragging = false;
        if(dragDist < 10) handleTap(e);
    }

    function handleTap(e) {
        if (isBattleMode || isViewMode) return;
        mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(cubes);

        if (intersects.length > 0) {
            const intersect = intersects[0];
            const obj = intersect.object;

            const isDelete = currentBlockType === 'delete' || e.shiftKey || e.button === 2;

            if (isDelete) {
                if (obj.position.lengthSq() < 0.1) return;
                
                const key = `${Math.round(obj.position.x)},${Math.round(obj.position.y)},${Math.round(obj.position.z)}`;
                blockMap.delete(key);

                robotGroup.remove(obj);
                cubes = cubes.filter(c => c !== obj);
                updateGhostCursor(e);
                return;
            }

            const face = intersect.face;
            const newPos = obj.position.clone().add(face.normal);
            
            let override = null;
            if (currentBlockType === 'normal') override = currentBlockColor;
            
            addCube(newPos.x, newPos.y, newPos.z, currentBlockType, face.normal, override);
            updateGhostCursor(e);
        }
    }

    function getInputState() {
        const move = { x: 0, y: 0 };
        const aim = { x: 0, y: 0 };
        let fire = false;
        let boost = false;

        // Gamepad
        if (Math.abs(gamepadVector.x) > 0.1) move.x = gamepadVector.x;
        if (Math.abs(gamepadVector.y) > 0.1) move.y = gamepadVector.y;
        if (Math.abs(gamepadRightVector.x) > 0.1) aim.x = gamepadRightVector.x;
        if (Math.abs(gamepadRightVector.y) > 0.1) aim.y = gamepadRightVector.y;
        if (gamepadFireState.all) fire = true;
        if (isGamepadBoosting) boost = true;

        // Touch
        if (Math.abs(inputVector.x) > 0.01 || Math.abs(inputVector.y) > 0.01) {
            move.x = inputVector.x;
            move.y = inputVector.y;
        }

        // Keyboard
        if (keys['KeyW']) move.y = -1;
        if (keys['KeyS']) move.y = 1;
        if (keys['KeyA']) move.x = -1;
        if (keys['KeyD']) move.x = 1;

        if (keys['ArrowUp']) aim.y = -1;
        if (keys['ArrowDown']) aim.y = 1;
        if (keys['ArrowLeft']) aim.x = -1;
        if (keys['ArrowRight']) aim.x = 1;

        if (keys['Space']) fire = true;
        if (keys['ShiftLeft']) boost = true;

        // Normalize
        const moveLen = Math.sqrt(move.x*move.x + move.y*move.y);
        if (moveLen > 1) { move.x /= moveLen; move.y /= moveLen; }

        const aimLen = Math.sqrt(aim.x*aim.x + aim.y*aim.y);
        if (aimLen > 1) { aim.x /= aimLen; aim.y /= aimLen; }

        return { move, aim, fire, boost };
    }

    function animate() {
        requestAnimationFrame(animate);
        frameCount++;
        
        try {
            if (!isBattleMode && controls) controls.update();

            if (isBattleMode) {
                // Pre-calc Inverse Matrices for Collision Optimization
                const playerInvMat = robotGroup.matrixWorld.clone().invert();
                enemies.forEach(e => e.invMat = e.group.matrixWorld.clone().invert());

                updateGamepad();
                updateWeapons();
                updateMonitor();

            // Cannon Input Logic
            if (cannonInput.isHolding && !cannonInput.volleyActive) {
                 if (Date.now() - cannonInput.pressTime > 300) {
                     attemptFireCannon('volley');
                     cannonInput.volleyActive = true; 
                 }
            }

            // Process Volley Queue
            if (cannonInput.volleyQueue > 0) {
                cannonInput.volleyTimer++;
                if (cannonInput.volleyTimer > 8) { 
                    fireBullet('cannon'); 
                    cannonInput.volleyQueue--;
                    cannonInput.volleyTimer = 0;
                }
            }

            const input = getInputState();

            // Auto Interception Logic
            updateInterceptors();

            if (inputState.fireWave) {
                fireWaveCannon();
            }
            updateBeams();

            const fireAll = input.fire || inputState.fireAll; // Combined fire
            const fireNormal = inputState.fireNormal || gamepadFireState.normal;
            const fireTriple = inputState.fireTriple || gamepadFireState.triple;
            const fireMissile = inputState.fireMissile || gamepadFireState.missile;
            
            if (fireAll) {
                attemptFire('normal');
                attemptFire('triple');
                attemptFire('missile');
            }
            if (fireNormal) attemptFire('normal');
            if (fireTriple) attemptFire('triple');
            if (fireMissile) attemptFire('missile');

            // Physics Constants
            const moveAccel = 0.15;
            const friction = 0.95;
            const rotAccel = 0.1;
            const maxRotSpeed = 0.05;

            // Movement
            let mx = input.move.x;
            let my = input.move.y;
            const moveDir = new THREE.Vector3(mx, 0, my);
            moveDir.applyQuaternion(robotGroup.quaternion);
            velocity.add(moveDir.multiplyScalar(moveAccel));
            velocity.multiplyScalar(friction);

            // Rotation
            const rx = input.aim.x;
            const ry = input.aim.y;
            const targetYaw = -rx * maxRotSpeed;
            const targetPitch = -ry * maxRotSpeed;
            
            currentAngularVelocity.y += (targetYaw - currentAngularVelocity.y) * rotAccel;
            currentAngularVelocity.x += (targetPitch - currentAngularVelocity.x) * rotAccel;

            robotGroup.rotateY(currentAngularVelocity.y);
            robotGroup.rotateX(currentAngularVelocity.x);

            if (input.boost || isBoosting) {
                let totalThrust = new THREE.Vector3(0,0,0);
                cubes.forEach(c => {
                    if (c.userData.isEngine) {
                        if (c.userData.isDead) return;
                        
                        const forceDir = c.userData.thrustDir.clone().applyQuaternion(robotGroup.quaternion).negate();
                        totalThrust.add(forceDir);
                        
                        const worldPos = c.position.clone().applyMatrix4(robotGroup.matrixWorld);
                        const exhaustDir = forceDir.clone().negate();

                        if (frameCount % (currentGraphics.trailSkip + 1) === 0) {
                            // Jet flame
                            if(Math.random()>0.1) {
                                createParticle(worldPos, exhaustDir.clone().multiplyScalar(0.8), 0x00ffff, 0.3, 10, 'normal');
                            }
                            
                            // Smoke
                            if(Math.random()>0.7) {
                                createParticle(worldPos, exhaustDir.clone().multiplyScalar(0.2), 0x555555, 0.5, 50, 'smoke');
                            }
                        }
                    }
                });
                velocity.add(totalThrust.normalize().multiplyScalar(0.06));
                shakeIntensity = Math.min(shakeIntensity + 0.02, 0.5);
            }

            robotGroup.position.add(velocity);

            if (dust && dust.visible) {
                const positions = dust.geometry.attributes.position.array;
                const range = 60;
                const rangeSq = range * range;
                const cx = camera.position.x;
                const cy = camera.position.y;
                const cz = camera.position.z;
                
                const forward = new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
                const fx = forward.x * range * 0.8;
                const fy = forward.y * range * 0.8;
                const fz = forward.z * range * 0.8;

                for(let i=0; i<positions.length; i+=3) {
                    const dx = positions[i] - cx;
                    const dy = positions[i+1] - cy;
                    const dz = positions[i+2] - cz;
                    
                    if (dx*dx + dy*dy + dz*dz > rangeSq) {
                        positions[i] = cx + fx + (Math.random()-0.5)*range;
                        positions[i+1] = cy + fy + (Math.random()-0.5)*range;
                        positions[i+2] = cz + fz + (Math.random()-0.5)*range;
                    }
                }
                dust.geometry.attributes.position.needsUpdate = true;
            }

            const offset = new THREE.Vector3(0, 15, 30);
            offset.applyQuaternion(robotGroup.quaternion);
            const targetPos = robotGroup.position.clone().add(offset);
            
            camera.position.lerp(targetPos, 0.1);

            // Dynamic FOV
            const speed = velocity.length();
            const targetFOV = 75 + speed * 5; 
            camera.fov += (targetFOV - camera.fov) * 0.1;
            camera.updateProjectionMatrix();
            
            camera.up.set(0, 1, 0).applyQuaternion(robotGroup.quaternion);
            camera.lookAt(robotGroup.position);

            spawnTimer++;
            if (spawnTimer > currentDifficulty.spawnRate && enemies.length < currentDifficulty.maxEnemies) {
                const rx = (Math.random() - 0.5) * 100;
                const rz = -40 - Math.random() * 60;
                spawnEnemy(rx, (Math.random()-0.5)*20, rz);
                spawnTimer = 0;
            }

            enemies.forEach(e => {
                e.group.lookAt(robotGroup.position);
                const dist = e.group.position.distanceTo(robotGroup.position);
                if (dist > 15) {
                    e.group.translateZ(0.03);
                }
                
                e.fireTimer++;
                const limit = e.fireInterval || currentDifficulty.fireInterval;
                if (e.fireTimer > limit) {
                    fireBullet(false, e.group, e.cubes);
                    e.fireTimer = Math.random() * 50;
                }

                // Reload logic for enemy weapons
                e.cubes.forEach(c => {
                    if (c.userData.reloadTimer > 0) c.userData.reloadTimer--;
                });
            });

            for (let i = bullets.length - 1; i >= 0; i--) {
                const b = bullets[i];

                if (b.userData.isMissile) {
                    // Homing Logic
                    if (b.userData.homingDelay > 0) {
                        b.userData.homingDelay--;
                        b.userData.vel.multiplyScalar(0.95); // Drag phase
                        b.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), b.userData.vel.clone().normalize());
                    } else {
                        if (!b.userData.target || (b.userData.target.parent === null && b.userData.target !== robotGroup)) {
                            b.userData.target = findNearestEnemy(b.position, b.userData.isPlayer);
                        }
                        
                        if (b.userData.target) {
                            const targetPos = b.userData.target.position.clone();
                            const dist = targetPos.distanceTo(b.position);
                            const desiredDir = targetPos.sub(b.position).normalize();
                            const currentDir = b.userData.vel.clone().normalize();
                            
                            // Calculate angle to target
                            const dot = currentDir.dot(desiredDir); // 1.0 = forward, 0 = side, -1 = behind

                            // Dynamic turn rate
                            let turnRate = b.userData.turnRate || 0.12;
                            let maxSpeed = b.userData.maxSpeed || 2.0;
                            
                            // Aggressive Homing (Close Range)
                            // If we are close (< 30.0), scale turn rate up and speed down based on proximity
                            if (dist < 30.0) {
                                const proximityFactor = (30.0 - dist) / 30.0; // 0.0 (far) -> 1.0 (close)
                                
                                // Increase turn rate significantly as we get closer
                                // Base 0.12 -> Max ~0.5
                                turnRate += proximityFactor * 0.4;
                                
                                // Decrease max speed significantly as we get closer
                                // Base 2.0 -> Min ~0.8
                                maxSpeed = 2.0 - (proximityFactor * 1.2);
                                
                                // Extra brake if angle is wide (orbiting prevention)
                                if (dot < 0.5) {
                                    turnRate += 0.2; 
                                    maxSpeed *= 0.7;
                                }
                            }

                            // Steer
                            const steer = desiredDir.sub(currentDir).multiplyScalar(turnRate);
                            const newDir = currentDir.add(steer).normalize();
                            
                            // Accelerate / Decelerate
                            let speed = b.userData.vel.length();
                            if (speed < maxSpeed) {
                                speed *= (b.userData.accel || 1.05);
                            } else {
                                // Strong braking if over speed in close quarters
                                speed *= (dist < 20.0) ? 0.85 : 0.95; 
                            }
                            if (speed < 0.4) speed = 0.4; // Minimum speed to prevent stop

                            b.userData.vel.copy(newDir.multiplyScalar(speed));
                            b.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), newDir);
                        }
                    }
                    
                    // Smoke Trail - cleaner
                    if (frameCount % (currentGraphics.trailSkip + 1) === 0) {
                        createParticle(b.position, new THREE.Vector3(0,0,0), 0xaaaaaa, 0.2, 40, 'smoke');
                    }
                }

                b.position.add(b.userData.vel);
                b.userData.life--;

                if (b.userData.life <= 0) {
                    scene.remove(b);
                    bullets.splice(i, 1);
                    continue;
                }

                if (b.userData.isPlayer) {
                    let hitEnemy = false;
                    
                    // Interceptor Logic: Check for collision with ENEMY BULLETS (Missiles)
                    if (b.userData.isInterceptor) {
                        for (let k = bullets.length - 1; k >= 0; k--) {
                            const enemyBullet = bullets[k];
                            // Must be enemy, missile, and alive
                            if (!enemyBullet.userData.isPlayer && enemyBullet.userData.isMissile) {
                                if (enemyBullet.position.distanceTo(b.position) < 1.0) {
                                    // Hit! Destroy both
                                    createParticle(b.position, new THREE.Vector3(0,0,0), 0x00ffaa, 0.5, 10, 'explosion');
                                    createExplosion(enemyBullet.position, 0xff0000, 0.5); // Small explosion for missile
                                    
                                    // Mark enemy bullet for death (don't splice here to avoid index shift)
                                    enemyBullet.userData.life = 0;
                                    enemyBullet.visible = false;
                                    
                                    hitEnemy = true; // Signals caller to remove 'b' (interceptor bullet)
                                    break;
                                }
                            }
                        }
                    }

                    if (!hitEnemy) {
                        for (let k = enemies.length - 1; k >= 0; k--) {
                            const enemy = enemies[k];
                            
                            // Optimization: Check bounding sphere roughly
                            if (enemy.group.position.distanceTo(b.position) > 30) continue;

                            // Optimization: Spatial lookup
                            const localPos = b.position.clone().applyMatrix4(enemy.invMat);
                            const lx = Math.round(localPos.x);
                            const ly = Math.round(localPos.y);
                            const lz = Math.round(localPos.z);
                            const key = `${lx},${ly},${lz}`;
                            
                            if (enemy.blockMap.has(key)) {
                                const c = enemy.blockMap.get(key);
                                // Collision Check
                                if (localPos.distanceTo(c.position) < 0.8) {
                                    const worldPos = c.position.clone().applyMatrix4(enemy.group.matrixWorld);
                                    createParticle(worldPos, b.userData.vel.clone().multiplyScalar(0.2), 0xffffff, 0.3, 5, 'explosion'); // Hit flash
                                    
                                    // Interceptor does ZERO damage
                                    if (b.userData.isInterceptor) {
                                        hitEnemy = true; 
                                        createParticle(worldPos, b.userData.vel.clone().multiplyScalar(-0.1), 0x00ffaa, 0.2, 5);
                                        break; 
                                    }

                                    if (b.userData.isMissile) {
                                        // Missile AOE Logic
                                        createExplosion(worldPos, 0xff00ff, 3.0); 
                                        const impactPos = worldPos.clone();
                                        const radius = 6.0;

                                        for (let m = enemy.cubes.length - 1; m >= 0; m--) {
                                            const tCube = enemy.cubes[m];
                                            const tPos = tCube.position.clone().applyMatrix4(enemy.group.matrixWorld);
                                            if (tPos.distanceTo(impactPos) < radius) {
                                                const currentHp = (tCube.userData.hp !== undefined) ? tCube.userData.hp : 1;
                                                tCube.userData.hp = Math.floor(currentHp * 0.75);
                                                createParticle(tPos, new THREE.Vector3(0,0,0), tCube.material.color.getHex(), 0.4, 20, 'smoke');
                                                if (tCube.userData.hp <= 0) {
                                                    createExplosion(tPos, tCube.material.color.getHex(), 0.8);
                                                    const isCore = (tCube.userData.type === 'core');
                                                    removeEnemyBlock(enemy, m);
                                                    if (isCore) {
                                                        createExplosion(enemy.group.position, 0xffa500, 2.5);
                                                        scene.remove(enemy.group);
                                                        enemies.splice(k, 1);
                                                        hitEnemy = true;
                                                        break; 
                                                    }
                                                } else {
                                                    const orig = tCube.material.color.getHex();
                                                    tCube.material.color.setHex(0xffffff);
                                                    setTimeout(()=>{ if(tCube.parent) tCube.material.color.setHex(orig); }, 50);
                                                }
                                            }
                                        }
                                        hitEnemy = true;
                                        break;
                                    } else {
                                        // Standard Bullet / Cannon Direct Hit
                                        if (c.userData.type === 'core') {
                                            createExplosion(enemy.group.position, 0xffa500, 2.5); 
                                            scene.remove(enemy.group);
                                            enemies.splice(k, 1);
                                            hitEnemy = true;
                                            break;
                                        }

                                        c.userData.hp = (c.userData.hp || 1) - 1;
                                        
                                        if (c.userData.hp <= 0) {
                                            let exScale = 0.8;
                                            if (b.userData.isCannon) exScale = 4.0;
                                            createExplosion(worldPos, c.material.color.getHex(), exScale); 

                                            if (b.userData.isCannon) {
                                                const impactPos = worldPos.clone();
                                                const radius = 2.5; 
                                                const targetIndex = enemy.cubes.indexOf(c);
                                                if(targetIndex !== -1) removeEnemyBlock(enemy, targetIndex);

                                                for (let m = enemy.cubes.length - 1; m >= 0; m--) {
                                                    const targetCube = enemy.cubes[m];
                                                    const tPos = targetCube.position.clone().applyMatrix4(enemy.group.matrixWorld);
                                                    if (tPos.distanceTo(impactPos) <= radius) {
                                                        createParticle(tPos, new THREE.Vector3(0,0,0), targetCube.material.color.getHex(), 0.5, 20, 'normal');
                                                        removeEnemyBlock(enemy, m);
                                                    }
                                                }
                                            } else {
                                                const targetIndex = enemy.cubes.indexOf(c);
                                                if(targetIndex !== -1) removeEnemyBlock(enemy, targetIndex);
                                            }
                                        } else {
                                            const orig = c.material.color.getHex();
                                            c.material.color.setHex(0xffffff);
                                            setTimeout(()=>{ if(c.parent) c.material.color.setHex(orig); }, 50);
                                        }
                                        hitEnemy = true;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                    if (hitEnemy) {
                        scene.remove(b);
                        bullets.splice(i, 1);
                        // Fix for splice issue when removing bullet being iterated?
                        // "i" is from outer loop: for (let i = bullets.length - 1; i >= 0; i--)
                        // This splice removes 'b'. 
                        // But if we ALSO removed an enemy bullet in the nested loop, we modified 'bullets'.
                        // wait, "enemyBullet" is inside "bullets" array too.
                        // If I remove enemyBullet (index k), and k > i, it's fine.
                        // If k < i, then i shifts. 
                        // But i is iterating backwards. k is also iterating backwards.
                        // If I remove k, indices > k shift down.
                        // If k > i, 'i' is unaffected.
                        // If k < i, 'i' index now points to element i-1. Since we do i--, it skips one? No.
                        // If I remove at k (where k < i), element at i becomes element at i-1.
                        // Next loop i-- accesses i-1 (which is the old i). So we visit 'old i' again?
                        // Let's trace. 
                        // i=5 (current). k=2 (target). splice(2,1). Length decreases. index 5 becomes 4.
                        // Next loop i=4. We process new 4 (which was old 5). We processed old 5 already!
                        // So we process same bullet twice?
                        // This could be problematic if logic is not idempotent.
                        // Bullet logic is usually "move, check collision". If run twice in one frame, it moves twice? No, movement is already done. Collision is checked twice.
                        // If we remove 'b' (at i) via splice(i,1), we continue.
                        
                        // To be safe, if we remove `enemyBullet`, we should probably adjust `i` if `k < i`.
                        // But wait, `bullets` contains BOTH player and enemy bullets.
                        // If I modify the array I'm iterating over (bullets), I need to be careful.
                        
                        // Simpler solution: Mark enemy bullet as dead (life=0) instead of splicing immediately inside nested loop.
                        // Let the main loop handle removal.
                    }
                } else {
                    let hit = false;
                    
                    // Optimization: Spatial Lookup for Player
                    const localPos = b.position.clone().applyMatrix4(playerInvMat);
                    const lx = Math.round(localPos.x);
                    const ly = Math.round(localPos.y);
                    const lz = Math.round(localPos.z);
                    const key = `${lx},${ly},${lz}`;

                    if (blockMap.has(key)) {
                        const c = blockMap.get(key);
                        if (!c.userData.isDead) {
                             if (localPos.distanceTo(c.position) < 0.8) {
                                deinstanceBlock(c);
                                const worldPos = c.position.clone().applyMatrix4(robotGroup.matrixWorld);
                                createParticle(worldPos, b.userData.vel.clone().multiplyScalar(0.2), 0xffffff, 0.3, 5, 'explosion'); // Hit Flash
                                
                                if (c.position.lengthSq() < 0.1) { 
                                    playerHP -= 10;
                                    document.getElementById('hp-display').innerText = "HP: " + playerHP;
                                    shakeIntensity += 0.4;
                                    if (playerHP <= 0) {
                                        createExplosion(robotGroup.position, 0x00ff00, 3.0);
                                        alert("GAME OVER");
                                        toggleMode();
                                        return;
                                    }
                                } else {
                                    c.userData.hp -= 1;
                                    if (c.userData.hp <= 0) {
                                        createExplosion(worldPos, c.material.color.getHex(), 0.8);
                                        c.visible = false;
                                        c.userData.isDead = true;
                                        c.userData.respawnTimer = 300; 
                                    } else {
                                        c.material.color.setHex(0xffffff);
                                        setTimeout(() => { if(!c.userData.isDead) c.material.color.setHex(c.userData.origColor); }, 100);
                                    }
                                }
                                hit = true;
                             }
                        }
                    }

                    if (hit) {
                        scene.remove(b);
                        bullets.splice(i, 1);
                    }
                }
            }

            if (shakeIntensity > 0) {
                const shakeOffset = new THREE.Vector3((Math.random()-0.5)*shakeIntensity, (Math.random()-0.5)*shakeIntensity, (Math.random()-0.5)*shakeIntensity);
                camera.position.add(shakeOffset);
                shakeIntensity *= 0.9;
                if(shakeIntensity < 0.1) shakeIntensity = 0;
            }

            particles.forEach((p, i) => {
                p.position.add(p.userData.vel);
                p.userData.life--;
                
                if (p.userData.type === 'smoke') {
                    p.scale.multiplyScalar(1.03);
                    p.material.opacity = (p.userData.life / p.userData.maxLife) * 0.5;
                    p.position.y += 0.02; 
                } else if (p.userData.type === 'explosion') {
                    p.scale.multiplyScalar(1.1);
                    p.material.opacity = (p.userData.life / p.userData.maxLife);
                } else {
                    p.material.opacity = p.userData.life / p.userData.maxLife;
                }

                if(p.userData.life <= 0){ 
                    scene.remove(p);
                    particlePool.push(p);
                    particles.splice(i,1);
                }
            });
            
            cubes.forEach(c => {
                // Update Reload Timer
                if (c.userData.reloadTimer > 0) c.userData.reloadTimer--;

                if (c.userData.isDead) {
                    c.userData.respawnTimer--;
                    if (c.userData.respawnTimer <= 0) {
                        c.visible = true;
                        c.userData.isDead = false;
                        c.userData.hp = c.userData.maxHp;
                        c.material.color.setHex(c.userData.origColor);
                        const worldPos = c.position.clone().applyMatrix4(robotGroup.matrixWorld);
                        createParticle(worldPos, new THREE.Vector3(0,0,0), 0x00ff00, 0.5, 30);
                    }
                } else if (c.userData.hp < c.userData.maxHp) {
                    const damageRatio = 1.0 - (c.userData.hp / c.userData.maxHp);
                    if (frameCount % (currentGraphics.trailSkip + 1) === 0) {
                        if(Math.random() < damageRatio * 0.1) {
                             const worldPos = c.position.clone().applyMatrix4(robotGroup.matrixWorld);
                             const smokeDir = new THREE.Vector3(Math.random()-0.5, Math.random()*0.5 + 0.2, Math.random()-0.5).normalize().multiplyScalar(0.05);
                             createParticle(worldPos, smokeDir, 0x222222, 0.6, 90, 'smoke');
                        }
                    }
                }
            });
        }
        
        // Render Pipeline
        renderer.clear();
        
        // 1. Main Scene
        renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
        
        if (isBattleMode && currentGraphics.bloom && composer) {
            // Update bloom settings dynamically
            bloomPass.strength = currentGraphics.bloomStrength || 1.5;
            bloomPass.radius = currentGraphics.bloomRadius || 0.4;
            composer.render();
        } else {
            renderer.render(scene, camera);
        }

        // 2. HUD (Battle Mode only)
        if (isBattleMode) {
            renderer.clearDepth(); // Clear depth so HUD renders on top
            
            const hudSize = 120;
            const padding = 20;
            const topBarHeight = 60; // 50px + padding
            
            const x = padding;
            const y = window.innerHeight - hudSize - topBarHeight;
            
            renderer.setScissorTest(true);
            renderer.setScissor(x, y, hudSize, hudSize);
            renderer.setViewport(x, y, hudSize, hudSize);
            
            renderer.render(sceneHUD, cameraHUD);
            
            renderer.setScissorTest(false);
        }
        } catch(e) {
            console.error("Animate Error:", e);
        }
    }

    function setupJoystick() {
        const area = document.getElementById('stick-area');
        const knob = document.getElementById('stick-knob');
        let start = {x:0, y:0};
        area.addEventListener('touchstart', e => { e.preventDefault(); start.x = e.touches[0].clientX; start.y = e.touches[0].clientY; }, {passive:false});
        area.addEventListener('touchmove', e => {
            e.preventDefault();
            const t = e.touches[0];
            let dx = t.clientX - start.x, dy = t.clientY - start.y;
            const dist = Math.sqrt(dx*dx + dy*dy), max = 45;
            if(dist>max) { dx = dx/dist*max; dy = dy/dist*max; }
            knob.style.transform = `translate(${dx}px, ${dy}px)`;
            inputVector = { x: dx/max, y: dy/max };
        }, {passive:false});
        area.addEventListener('touchend', e => { e.preventDefault(); knob.style.transform = `translate(0,0)`; inputVector = { x: 0, y: 0 }; });
    }

    function setupButtons() {
        const boostBtn = document.getElementById('boost-btn');
        const fireBtn = document.getElementById('fire-btn');
        const normalBtn = document.getElementById('normal-btn');
        const tripleBtn = document.getElementById('triple-btn');
        const missileBtn = document.getElementById('missile-btn');
        const waveBtn = document.getElementById('wave-btn');

        const setPress = (el, val) => {
            el.addEventListener('touchstart', e=>{e.preventDefault(); val(true)}, {passive:false});
            el.addEventListener('touchend', e=>{e.preventDefault(); val(false)});
            el.addEventListener('mousedown', ()=>val(true));
            el.addEventListener('mouseup', ()=>val(false));
            el.addEventListener('mouseleave', ()=>val(false));
        };
        setPress(boostBtn, v => isBoosting = v);
        
        setPress(fireBtn, v => inputState.fireAll = v);
        setPress(normalBtn, v => inputState.fireNormal = v);
        setPress(tripleBtn, v => inputState.fireTriple = v);
        setPress(missileBtn, v => inputState.fireMissile = v);
        setPress(waveBtn, v => inputState.fireWave = v);

        const cannonBtn = document.getElementById('cannon-btn');
        if (cannonBtn) {
            const startPress = (e) => {
                e.preventDefault();
                cannonInput.isHolding = true;
                cannonInput.pressTime = Date.now();
                cannonInput.volleyActive = false;
            };
            const endPress = (e) => {
                e.preventDefault();
                if (cannonInput.isHolding) {
                    cannonInput.isHolding = false;
                    const duration = Date.now() - cannonInput.pressTime;
                    if (duration < 300 && !cannonInput.volleyActive) {
                        attemptFireCannon('single');
                    }
                }
            };
            
            cannonBtn.addEventListener('touchstart', startPress, {passive:false});
            cannonBtn.addEventListener('mousedown', startPress);
            cannonBtn.addEventListener('touchend', endPress);
            cannonBtn.addEventListener('mouseup', endPress);
            cannonBtn.addEventListener('mouseleave', endPress);
        }
    }

    function updateGamepad() {
        const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
        if (!gamepads) return;
        const gp = gamepads[0];
        if (!gp) return;

        // Left Stick (Move)
        gamepadVector.x = Math.abs(gp.axes[0]) > 0.1 ? gp.axes[0] : 0;
        gamepadVector.y = Math.abs(gp.axes[1]) > 0.1 ? gp.axes[1] : 0;

        // Right Stick (Camera)
        gamepadRightVector.x = Math.abs(gp.axes[2]) > 0.1 ? gp.axes[2] : 0;
        gamepadRightVector.y = Math.abs(gp.axes[3]) > 0.1 ? gp.axes[3] : 0;

        // Buttons
        // 0: A/Cross -> Boost
        isGamepadBoosting = gp.buttons[0].pressed;

        // 7: R2/RT -> All Fire
        // 5: R1/RB -> Normal Fire
        // 4: L1/LB -> Triple Fire
        // 6: L2/LT -> Missile Fire
        gamepadFireState.all = gp.buttons[7].pressed;
        gamepadFireState.normal = gp.buttons[5].pressed;
        gamepadFireState.triple = gp.buttons[4].pressed;
        gamepadFireState.missile = gp.buttons[6].pressed;

        // Save state (only needed if we need edges, but currently not needed for continuous fire)
        for (let i = 0; i < gp.buttons.length; i++) {
            prevGamepadButtons[i] = gp.buttons[i].pressed;
        }
    }

    function findNearestEnemy(pos, isPlayer) {
        let nearest = null;
        let minDist = Infinity;

        if (isPlayer) {
            enemies.forEach(e => {
                const dist = e.group.position.distanceTo(pos);
                if (dist < minDist) {
                    minDist = dist;
                    nearest = e.group;
                }
            });
        } else {
            nearest = robotGroup;
        }
        return nearest;
    }

    function fireBullet(targetTypeOrIsPlayer = true, sourceGroup = null, sourceCubes = null) {
        if(!isBattleMode) return;

        // 引数の解釈を調整
        let isPlayer = true;
        let targetType = 'all';
        let firingGroup = robotGroup;
        let firingCubes = cubes;

        if (typeof targetTypeOrIsPlayer === 'string') {
            // プレイヤーからの発射 (ボタン経由)
            isPlayer = true;
            targetType = targetTypeOrIsPlayer;
            firingGroup = robotGroup;
            firingCubes = cubes;
        } else {
            // 敵または汎用的な呼び出し
            isPlayer = targetTypeOrIsPlayer;
            targetType = 'all';
            firingGroup = isPlayer ? robotGroup : sourceGroup;
            firingCubes = isPlayer ? cubes : sourceCubes;
        }
        
        const color = isPlayer ? 0xffff00 : 0xff00ff;

        firingCubes.forEach(c => {
            if (c.userData.isTurret) {
                if (c.userData.isDead) return;
                
                // 発射対象のフィルタリング
                const isTriple = (c.userData.subType === 'triple');
                const isMissile = (c.userData.subType === 'missile');
                const isCannon = (c.userData.subType === 'cannon');
                const isInterceptor = (c.userData.subType === 'interceptor');

                if (targetType === 'normal' && (isTriple || isMissile || isCannon || isInterceptor)) return;
                if (targetType === 'triple' && !isTriple) return;
                if (targetType === 'missile' && !isMissile) return;
                if (targetType === 'cannon' && !isCannon) return;

                const fireDir = c.userData.fireDir.clone().applyQuaternion(firingGroup.quaternion).normalize();
                
                if (isCannon) {
                    const spawnPos = c.position.clone().applyMatrix4(firingGroup.matrixWorld).add(fireDir.clone().multiplyScalar(1.0));
                    
                    const shellGeo = CANNON_SHELL_GEOMETRY;
                    const shellMat = bulletMaterial(0xffddaa); // Hot metal
                    const shell = new THREE.Mesh(shellGeo, shellMat);
                    shell.position.copy(spawnPos);
                    
                    shell.userData = { 
                        vel: fireDir.clone().multiplyScalar(3.0), // Fast
                        life: 150, 
                        isPlayer: isPlayer, 
                        isCannon: true 
                    };
                    scene.add(shell);
                    bullets.push(shell);

                    // Recoil logic: Strong push back (Increased)
                    if (isPlayer) {
                        const recoilForce = fireDir.clone().negate().multiplyScalar(0.4); 
                        velocity.add(recoilForce);
                        shakeIntensity += 0.5;
                    }

                    // Intense Smoke
                    for(let i=0; i<8; i++) {
                         const sDir = fireDir.clone().multiplyScalar(0.5 + Math.random()*0.5);
                         createParticle(spawnPos, sDir, 0x333333, 0.6 + Math.random()*0.4, 40 + Math.random()*20, 'smoke');
                    }
                    
                    // Intense Sparks
                    for(let i=0; i<12; i++) {
                         const sDir = fireDir.clone().add(new THREE.Vector3((Math.random()-0.5)*0.8, (Math.random()-0.5)*0.8, (Math.random()-0.5)*0.8)).normalize().multiplyScalar(1.0 + Math.random()*1.0);
                         createParticle(spawnPos, sDir, 0xffaa00, 0.15, 10 + Math.random()*10, 'normal');
                    }
                    return;

                } else if (isMissile) {
                    if (c.userData.reloadTimer > 0) return;
                    c.userData.reloadTimer = c.userData.missileReloadTime; // Set reload timer

                    const spawnPos = c.position.clone().applyMatrix4(firingGroup.matrixWorld).add(fireDir.clone().multiplyScalar(0.6));
                    const missileGeo = MISSILE_GEOMETRY;
                    const missile = new THREE.Mesh(missileGeo, bulletMaterial(color));
                    missile.position.copy(spawnPos);
                    
                    // Spread logic
                    const spread = new THREE.Vector3((Math.random()-0.5), (Math.random()-0.5), (Math.random()-0.5)).multiplyScalar(0.8);
                    const launchDir = fireDir.clone().add(spread).normalize();

                    // Look at fire direction
                    const targetQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1), launchDir);
                    missile.quaternion.copy(targetQ);

                    missile.userData = { 
                        vel: launchDir.multiplyScalar(0.8), // Start with ejection speed
                        maxSpeed: 2.0,
                        turnRate: 0.12, // Smoother turns
                        accel: 1.05,
                        life: 300, 
                        homingDelay: 15, // Fly straight first
                        isPlayer: isPlayer, 
                        isMissile: true,
                        target: findNearestEnemy(spawnPos, isPlayer)
                    };
                    scene.add(missile);
                    bullets.push(missile);

                    createParticle(spawnPos, fireDir.clone().multiplyScalar(0.2), 0xaaaaaa, 0.5, 20, 'smoke');
                    return;

                } else if (isTriple) {
                    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.userData.fireDir);
                    const worldQ = firingGroup.quaternion.clone().multiply(q);
                    
                    const localOffsets = [
                        new THREE.Vector3(0, 0.4, -0.15), 
                        new THREE.Vector3(-0.15, 0.4, 0.1), 
                        new THREE.Vector3(0.15, 0.4, 0.1)
                    ];
                    
                    localOffsets.forEach(off => {
                         const worldOffset = off.clone().applyQuaternion(worldQ);
                         const spawnPos = c.position.clone().applyMatrix4(firingGroup.matrixWorld).add(worldOffset);
                         
                         const bullet = new THREE.Mesh(TRIPLE_BULLET_GEOMETRY, bulletMaterial(color));
                         bullet.position.copy(spawnPos);
                         bullet.userData = { vel: fireDir.clone().multiplyScalar(2.0), life: 120, isPlayer: isPlayer };
                         scene.add(bullet);
                         bullets.push(bullet);
                         createParticle(bullet.position, fireDir.clone().multiplyScalar(0.5), color, 0.3, 10);
                    });
                } else {
                    const worldPos = c.position.clone().applyMatrix4(firingGroup.matrixWorld);
                    const bullet = new THREE.Mesh(BULLET_GEOMETRY, bulletMaterial(color));
                    bullet.position.copy(worldPos).add(fireDir.clone().multiplyScalar(0.8));
                    bullet.userData = { vel: fireDir.multiplyScalar(2.0), life: 120, isPlayer: isPlayer };
                    scene.add(bullet);
                    bullets.push(bullet);
                    createParticle(bullet.position, fireDir.multiplyScalar(0.5), color, 0.4, 10);
                }
            }
        });
    }
    
    function createParticle(pos, dir, color=0xffaa00, size=0.2, life=20, type='normal') {
        let elm = particlePool.pop();
        if (!elm) {
            elm = new THREE.Mesh(PARTICLE_GEOMETRY, new THREE.MeshBasicMaterial({ transparent: true }));
        }
        elm.material.color.setHex(color);
        elm.material.opacity = (type === 'normal') ? 1.0 : 0.8;
        elm.visible = true;
        elm.position.copy(pos);
        elm.scale.set(size, size, size);
        
        let spreadVal = 0.2;
        if(type === 'smoke') spreadVal = 0.1;
        if(type === 'explosion') spreadVal = 0.5;

        const spread = new THREE.Vector3((Math.random()-0.5)*spreadVal, (Math.random()-0.5)*spreadVal, (Math.random()-0.5)*spreadVal);
        const adjustedLife = life * currentGraphics.lifeMult;
        elm.userData = { vel: dir.clone().add(spread), life: adjustedLife, maxLife:adjustedLife, type: type };
        scene.add(elm);
        particles.push(elm);
    }

    function createExplosion(pos, color, scale = 1.0) {
        const gScale = currentGraphics.explosionScale;
        
        // Flash
        createParticle(pos, new THREE.Vector3(0,0,0), 0xffffff, 2.0 * scale * gScale, 5, 'explosion');
        
        // Debris
        const debrisCount = Math.floor(15 * scale * currentGraphics.particleMult);
        for(let i=0; i<debrisCount; i++) {
             const dir = new THREE.Vector3(Math.random()-0.5, Math.random()-0.5, Math.random()-0.5).normalize().multiplyScalar(0.4 * scale);
             createParticle(pos, dir, color, 0.3 * scale * gScale, 40, 'normal');
        }

        // Smoke
        const smokeCount = Math.floor(8 * scale * currentGraphics.particleMult);
        for(let i=0; i<smokeCount; i++) {
             const dir = new THREE.Vector3(Math.random()-0.5, Math.random()*0.5, Math.random()-0.5).normalize().multiplyScalar(0.15 * scale);
             createParticle(pos, dir, 0x555555, 0.8 * scale * gScale, 70, 'smoke');
        }

        shakeIntensity += 0.2 * scale;
    }

    function onWindowResize() {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
        if(composer) composer.setSize(window.innerWidth, window.innerHeight);
    }

    function getEnemyLayout(type) {
        const core = {x:0, y:0, z:0, type:'core', dir:new THREE.Vector3(0,0,1)};
        const engine = {x:0, y:0, z:-1, type:'engine', dir:new THREE.Vector3(0,0,-1)};
        
        if (type === 'easy') {
            return [
                core, engine,
                {x:0, y:1, z:0, type:'turret', dir:new THREE.Vector3(0,1,0)}
            ];
        } else if (type === 'hard') {
            return [
                core, engine,
                // Front Armor Shield
                {x:0, y:0, z:1, type:'armor', dir:new THREE.Vector3(0,0,1)},
                {x:1, y:0, z:1, type:'armor', dir:new THREE.Vector3(0,0,1)},
                {x:-1, y:0, z:1, type:'armor', dir:new THREE.Vector3(0,0,1)},
                {x:0, y:1, z:1, type:'armor', dir:new THREE.Vector3(0,0,1)},
                {x:0, y:-1, z:1, type:'armor', dir:new THREE.Vector3(0,0,1)},
                // Shoulder Missiles
                {x:1, y:1, z:0, type:'missile', dir:new THREE.Vector3(0,0,1)},
                {x:-1, y:1, z:0, type:'missile', dir:new THREE.Vector3(0,0,1)},
                // Wing Triples
                {x:2, y:0, z:0, type:'triple', dir:new THREE.Vector3(0,0,1)},
                {x:-2, y:0, z:0, type:'triple', dir:new THREE.Vector3(0,0,1)}
            ];
        } else {
            return [
                core, engine,
                {x:1, y:0, z:0, type:'normal', dir:new THREE.Vector3(1,0,0)},
                {x:-1, y:0, z:0, type:'normal', dir:new THREE.Vector3(-1,0,0)},
                {x:1, y:0, z:1, type:'turret', dir:new THREE.Vector3(0,0,1)},
                {x:-1, y:0, z:1, type:'turret', dir:new THREE.Vector3(0,0,1)},
                {x:0, y:1, z:0, type:'normal', dir:new THREE.Vector3(0,1,0)},
                {x:0, y:-1, z:0, type:'normal', dir:new THREE.Vector3(0,-1,0)}
            ];
        }
    }

    function spawnEnemy(x, y, z) {
        const group = new THREE.Group();
        const cubesArr = [];
        scene.add(group);
        group.position.set(x, y, z);
        group.lookAt(robotGroup.position);

        const blocks = enemyRobotLayout || getEnemyLayout(currentDifficulty.enemyType);

        blocks.forEach(b => {
            let color = b.color ?? 0xff0000;
            let emissive = 0x330000;

            if (b.type === 'core') { color = 0x00ff00; emissive = 0x00ff00; }
            if (b.type === 'engine') { color = 0xff3300; emissive = 0xff4400; }
            if (b.type === 'turret') { color = 0xffd700; emissive = 0x332200; }
            if (b.type === 'armor') { color = 0x888888; emissive = 0x000000; }
            if (b.type === 'missile') { color = 0x444444; emissive = 0x000000; }

            const material = new THREE.MeshStandardMaterial({ 
                color: color, roughness: 0.3, metalness: 0.5, emissive: emissive
            });
            
            const cube = new THREE.Mesh(CUBE_GEOMETRY, material);
            cube.position.set(b.x, b.y, b.z);
            
            let hp = 3;
            if (b.type === 'armor') hp = 10;
            
            cube.userData = { 
                type: b.type, 
                direction: b.dir,
                hp: hp,
                maxHp: hp
            };

            const line = new THREE.LineSegments(CUBE_EDGES_GEOMETRY, EDGE_MATERIAL);
            cube.add(line);

            if (b.type === 'engine') {
                const partGeo = ENGINE_CONE_GEOMETRY;
                const partMat = ENGINE_CONE_MATERIAL;
                const offsetNum = 0.3;
                cube.userData.isEngine = true;
                cube.userData.thrustDir = b.dir;
                
                const part = new THREE.Mesh(partGeo, partMat);
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.dir);
                part.setRotationFromQuaternion(quaternion);
                part.position.add(b.dir.clone().multiplyScalar(offsetNum));
                cube.add(part);
            }
            else if (b.type === 'turret') {
                const partGeo = TURRET_BARREL_GEOMETRY;
                const partMat = STEEL_MATERIAL;
                const offsetNum = 0.4;
                cube.userData.isTurret = true;
                cube.userData.fireDir = b.dir;
                
                const part = new THREE.Mesh(partGeo, partMat);
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.dir);
                part.setRotationFromQuaternion(quaternion);
                part.position.add(b.dir.clone().multiplyScalar(offsetNum));
                cube.add(part);
            }
            else if (b.type === 'missile') {
                cube.userData.isTurret = true;
                cube.userData.subType = 'missile';
                cube.userData.fireDir = b.dir;
                cube.userData.reloadTimer = 0;
                cube.userData.missileReloadTime = 240;

                const group = new THREE.Group();
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.dir);
                group.setRotationFromQuaternion(quaternion);
                group.position.add(b.dir.clone().multiplyScalar(0.2)); 
                
                const podGeo = MISSILE_POD_GEOMETRY;
                const podMat = MISSILE_POD_MATERIAL;
                const pod = new THREE.Mesh(podGeo, podMat);
                group.add(pod);

                const tubeGeo = MISSILE_TUBE_GEOMETRY;
                const tubeMat = MISSILE_TUBE_MATERIAL;
                const offsets = [
                    {x: -0.15, y: 0.15}, {x: 0.15, y: 0.15},
                    {x: -0.15, y: -0.15}, {x: 0.15, y: -0.15}
                ];
                offsets.forEach(off => {
                    const tube = new THREE.Mesh(tubeGeo, tubeMat);
                    tube.rotation.x = Math.PI / 2;
                    tube.position.set(off.x, off.y, 0.4);
                    group.add(tube);
                });
                cube.add(group);
            }

            group.add(cube);
            cubesArr.push(cube);
        });

        const eMap = new Map();
        cubesArr.forEach(c => {
             const key = `${Math.round(c.position.x)},${Math.round(c.position.y)},${Math.round(c.position.z)}`;
             eMap.set(key, c);
        });
        
        enemies.push({ 
            group: group, 
            cubes: cubesArr,
            blockMap: eMap, 
            fireTimer: Math.random() * 100,
            fireInterval: currentDifficulty.fireInterval 
        });
    }

    function updateInterceptors() {
        const state = weaponState.interceptor;
        const stats = WEAPON_STATS.interceptor;
        
        // Cooldown/Reload management
        if (state.cooldown > 0) state.cooldown--;
        if (state.reloadTimer > 0) {
            state.reloadTimer--;
            if (state.reloadTimer <= 0) state.ammo = stats.maxAmmo;
            return; // Reloading, cannot fire
        }
        if (state.ammo <= 0) {
            state.reloadTimer = stats.reloadTime;
            return;
        }
        if (state.cooldown > 0) return;

        // Target acquisition
        // Find nearest enemy missile within range
        let target = null;
        let minDist = 45; // Range
        const myPos = robotGroup.position;

        for (const b of bullets) {
            if (!b.userData.isPlayer && b.userData.isMissile) {
                const dist = b.position.distanceTo(myPos);
                if (dist < minDist) {
                    minDist = dist;
                    target = b;
                }
            }
        }

        if (target) {
            // Fire from all interceptors
            let fired = false;
            cubes.forEach(c => {
                if (c.userData.subType === 'interceptor' && !c.userData.isDead) {
                    // Fire logic
                    const startPos = c.position.clone().applyMatrix4(robotGroup.matrixWorld).add(new THREE.Vector3(0, 0.5, 0));
                    
                    // Simple lead calculation (predictive aim not strictly needed for this speed/dist, but helpful)
                    // Interceptor speed ~3.5, Missile speed ~2.0
                    // Just aim directly for now as they are fast
                    const dir = target.position.clone().sub(startPos).normalize();
                    
                    // Create Bullet
                    const bullet = new THREE.Mesh(INTERCEPTOR_BULLET_GEOMETRY, bulletMaterial(0x00ffaa));
                    bullet.position.copy(startPos);
                    bullet.userData = { 
                        vel: dir.multiplyScalar(3.5), 
                        life: 40, 
                        isPlayer: true, 
                        isInterceptor: true,
                        damage: 0 
                    };
                    scene.add(bullet);
                    bullets.push(bullet);
                    
                    // Visuals
                    createParticle(startPos, dir.clone().multiplyScalar(0.2), 0x00ffaa, 0.2, 5);
                    
                    // Rotate dome to face target (visual only)
                    const dome = c.children[0].children[1]; // Group -> Dome
                    if (dome) {
                        // This is local rotation, might be tricky. Skip complex IK for now.
                    }
                    fired = true;
                }
            });

            if (fired) {
                state.ammo--;
                state.cooldown = stats.fireDelay;
                if (state.ammo <= 0) state.reloadTimer = stats.reloadTime;
            }
        }
    }

    function fireWaveCannon() {
        if (!isBattleMode) return;
        const state = weaponState.wave;
        const stats = WEAPON_STATS.wave;
        
        if (state.reloadTimer > 0) return;
        if (state.ammo <= 0) return;

        // Start Charge for all wave blocks
        let fired = false;
        cubes.forEach(c => {
            if (c.userData.subType === 'wave' && !c.userData.isDead) {
                // Only fire if idle
                if (c.userData.beamState.phase === 'idle') {
                    c.userData.beamState.phase = 'charging';
                    c.userData.beamState.timer = 0;
                    fired = true;
                }
            }
        });

        if (fired) {
            state.ammo--;
            state.reloadTimer = stats.reloadTime; 
        }
    }

    function updateBeams() {
        if (!isBattleMode) return;
        
        const stats = WEAPON_STATS.wave;

        cubes.forEach(c => {
            if (c.userData.subType !== 'wave') return;
            if (c.userData.isDead) {
                if (c.userData.beamMesh) c.userData.beamMesh.visible = false;
                c.userData.beamState.phase = 'idle';
                return;
            }

            const bState = c.userData.beamState;

            if (bState.phase === 'idle') return;

            // Charging Phase
            if (bState.phase === 'charging') {
                bState.timer++;
                
                // Visuals: Suction Particles
                if (frameCount % 2 === 0) {
                     // Muzzle position approx
                     const group = c.children.find(child => child.isGroup);
                     const worldPos = group ? group.localToWorld(new THREE.Vector3(0, 1.2, 0)) : c.position.clone(); // 1.2 is barrel length approx
                     
                     const rnd = new THREE.Vector3((Math.random()-0.5), (Math.random()-0.5), (Math.random()-0.5)).normalize().multiplyScalar(3.0);
                     const pPos = worldPos.clone().add(rnd);
                     const dir = worldPos.clone().sub(pPos).normalize().multiplyScalar(0.3); // Suck in
                     
                     createParticle(pPos, dir, 0x00ffff, 0.2, 15, 'normal');
                }
                
                // Shake (increasing)
                shakeIntensity = Math.max(shakeIntensity, (bState.timer / stats.chargeTime) * 0.1);

                if (bState.timer >= stats.chargeTime) {
                    bState.phase = 'firing';
                    bState.timer = 0;
                    
                    // Initialize Mesh
                    if (!c.userData.beamMesh) {
                        const beamGroup = new THREE.Group();
                        
                        // Core
                        const coreGeo = new THREE.CylinderGeometry(0.4, 0.4, 100, 8, 1, true);
                        coreGeo.translate(0, 50, 0); // Pivot base
                        const coreMat = new THREE.MeshBasicMaterial({ 
                            color: 0xffffff, 
                            transparent: true, 
                            opacity: 0.9,
                            blending: THREE.AdditiveBlending 
                        });
                        const core = new THREE.Mesh(coreGeo, coreMat);
                        beamGroup.add(core);
                        
                        // Outer Glow
                        const glowGeo = new THREE.CylinderGeometry(1.2, 1.2, 100, 8, 1, true);
                        glowGeo.translate(0, 50, 0);
                        const glowMat = new THREE.MeshBasicMaterial({ 
                            color: 0x00ffff, 
                            transparent: true, 
                            opacity: 0.5,
                            blending: THREE.AdditiveBlending,
                            side: THREE.DoubleSide
                        });
                        const glow = new THREE.Mesh(glowGeo, glowMat);
                        beamGroup.add(glow);
                        
                        c.userData.beamMesh = beamGroup;
                        
                        // Attach to visual group to inherit rotation
                        const group = c.children.find(child => child.isGroup);
                        if(group) group.add(beamGroup);
                        else c.add(beamGroup);
                    }
                    c.userData.beamMesh.visible = true;
                    // Flash
                    createExplosion(c.position.clone().applyMatrix4(robotGroup.matrixWorld), 0x00ffff, 2.0);
                }
            }
            
            // Firing Phase
            else if (bState.phase === 'firing') {
                bState.timer++;
                
                // Animate Width
                const progress = bState.timer / stats.duration;
                let w = 1.0;
                if (progress < 0.2) w = progress * 5; 
                else if (progress > 0.8) w = (1 - progress) * 5;
                
                if (c.userData.beamMesh) {
                    c.userData.beamMesh.scale.set(w, 1, w);
                    // Add some noise to scale for flickering energy
                    const flicker = 1.0 + (Math.random()-0.5)*0.2;
                    c.userData.beamMesh.scale.multiplyScalar(flicker);
                }
                
                // Steady Shake (No recoil movement)
                shakeIntensity += 0.05;
                
                // Collision Logic
                if (frameCount % 4 === 0) { 
                    const group = c.children.find(child => child.isGroup);
                    const muzzlePos = group ? group.localToWorld(new THREE.Vector3(0, 1.0, 0)) : c.position.clone();
                    const fireDir = c.userData.fireDir.clone().applyQuaternion(robotGroup.quaternion).normalize();
                    const p1 = muzzlePos;
                    const p2 = muzzlePos.clone().add(fireDir.clone().multiplyScalar(150)); // Range
                    const radius = 6.0 * w; 

                    for (let i = enemies.length - 1; i >= 0; i--) {
                        const e = enemies[i];
                        let enemyDestroyed = false;

                        for (let j = e.cubes.length - 1; j >= 0; j--) {
                            const ec = e.cubes[j];
                            const ePos = ec.position.clone().applyMatrix4(e.group.matrixWorld);
                            
                            // Dist to line
                            const v = p2.clone().sub(p1);
                            const wVec = ePos.clone().sub(p1);
                            const c1 = wVec.dot(v);
                            const c2 = v.dot(v);
                            const t = Math.max(0, Math.min(1, c1 / c2));
                            const closest = p1.clone().add(v.multiplyScalar(t));
                            
                            if (ePos.distanceTo(closest) < radius) {
                                // Hit
                                createParticle(ePos, new THREE.Vector3(0,0,0), ec.material.color.getHex(), 0.6, 10, 'normal');
                                ec.userData.hp -= 20; // Massive damage
                                if (ec.userData.hp <= 0) {
                                    createExplosion(ePos, ec.material.color.getHex(), 1.5);
                                    
                                    removeEnemyBlock(e, j);

                                    if (ec.userData.type === 'core') {
                                        createExplosion(e.group.position, 0xffa500, 2.5);
                                        scene.remove(e.group);
                                        enemies.splice(i, 1);
                                        enemyDestroyed = true;
                                        break; 
                                    }
                                }
                            }
                        }
                        if (enemyDestroyed) continue;
                    }
                }

                if (bState.timer >= stats.duration) {
                    bState.phase = 'cooldown';
                    bState.timer = 0;
                    if(c.userData.beamMesh) c.userData.beamMesh.visible = false;
                }
            }
            else if (bState.phase === 'cooldown') {
                // Just wait for global reload, reset local state
                bState.phase = 'idle';
            }
        });
    }

    function updateWeapons() {
        const types = ['normal', 'triple', 'missile', 'interceptor', 'wave'];
        types.forEach(type => {
            const state = weaponState[type];
            const stats = WEAPON_STATS[type];
            
            if (type === 'interceptor') return; // Handled in updateInterceptors

            if (state.cooldown > 0) state.cooldown--;
            
            if (state.reloadTimer > 0) {
                state.reloadTimer--;
                if (state.reloadTimer <= 0) {
                    state.ammo = stats.maxAmmo;
                }
            }
        });

        // Cannon specialized update
        const cState = weaponState.cannon;
        const cStats = WEAPON_STATS.cannon;
        if (cState.cooldown > 0) cState.cooldown--;
        
        cState.reloads.forEach((t, i) => {
            if (t > 0) cState.reloads[i]--;
        });
        // Count ready charges
        cState.ammo = cState.reloads.filter(t => t <= 0).length;

        // Update Cannon UI
        for(let i=0; i<3; i++) {
             const bar = document.getElementById('c-gauge-' + (i+1));
             if (bar) {
                 const t = cState.reloads[i];
                 if (t <= 0) {
                     bar.style.width = '100%';
                     bar.style.background = '#00ff00';
                 } else {
                     const pct = 1.0 - (t / cStats.reloadTime);
                     bar.style.width = (pct * 100) + '%';
                     bar.style.background = '#ff4400';
                 }
             }
        }
        
        // Update UI
        const ammoDiv = document.getElementById('ammo-display');
        if (ammoDiv) {
            const nState = weaponState.normal;
            const tState = weaponState.triple;
            const mState = weaponState.missile;
            const wState = weaponState.wave;
            
            let nText = nState.reloadTimer > 0 ? "RELOAD" : nState.ammo;
            let tText = tState.reloadTimer > 0 ? "RELOAD" : tState.ammo;
            let mText = mState.reloadTimer > 0 ? "RELOAD" : mState.ammo;
            let wText = wState.reloadTimer > 0 ? "CHG" : (wState.ammo > 0 ? "RDY" : "EMPTY");

            const ammoHtml = `<span style="color:${nState.reloadTimer>0?'red':'cyan'}">NRM: ${nText}</span>` +
                                `<span style="margin-left: 10px; color:${tState.reloadTimer>0?'red':'orange'}">TRP: ${tText}</span>` +
                                `<span style="margin-left: 10px; color:${mState.reloadTimer>0?'red':'#9933ff'}">MSL: ${mText}</span>` +
                                `<span style="margin-left: 10px; color:${wState.reloadTimer>0?'red':'#00ffff'}">WAV: ${wText}</span>`;
            if (ammoHtml !== lastAmmoHtml) {
                lastAmmoHtml = ammoHtml;
                ammoDiv.innerHTML = ammoHtml;
            }

            // Update Wave Button visuals
            const wBtn = document.getElementById('wave-btn');
            if (wBtn) {
                const waveStyleKey = wState.reloadTimer > 0
                    ? 'reload:' + Math.round((1.0 - (wState.reloadTimer / WEAPON_STATS.wave.reloadTime)) * 100)
                    : (wState.ammo > 0 ? 'ready' : 'empty');
                if (waveStyleKey !== lastWaveStyleKey) {
                    lastWaveStyleKey = waveStyleKey;
                    if (wState.reloadTimer > 0) {
                        const pct = 1.0 - (wState.reloadTimer / WEAPON_STATS.wave.reloadTime);
                        wBtn.style.background = `linear-gradient(to top, rgba(0,255,255,0.1) ${pct*100}%, rgba(50,0,0,0.5) ${pct*100}%)`;
                        wBtn.style.borderColor = '#550000';
                        wBtn.style.color = '#888';
                    } else if (wState.ammo > 0) {
                        wBtn.style.background = 'rgba(0, 255, 255, 0.2)';
                        wBtn.style.borderColor = '#00ffff';
                        wBtn.style.color = '#00ffff';
                    }
                }
            }
        }
    }

    function attemptFire(type) {
        const state = weaponState[type];
        const stats = WEAPON_STATS[type];

        if (state.reloadTimer > 0) return; // Reloading
        if (state.cooldown > 0) return;    // Cooling down
        if (state.ammo <= 0) {             // Out of ammo
             state.reloadTimer = stats.reloadTime;
             return;
        }

        // Fire!
        fireBullet(type); 
        state.ammo--;
        state.cooldown = stats.fireDelay;
        
        if (state.ammo <= 0) {
            state.reloadTimer = stats.reloadTime;
        }
    }

    function attemptFireCannon(mode) {
        const state = weaponState.cannon;
        const stats = WEAPON_STATS.cannon;
        
        // Find ready charges
        let readyIndices = [];
        state.reloads.forEach((t, i) => { if(t <= 0) readyIndices.push(i); });
        
        if (readyIndices.length === 0) return; // No ammo
        
        if (mode === 'single') {
            // Fire first available
            const idx = readyIndices[0];
            fireBullet('cannon');
            state.reloads[idx] = stats.reloadTime;
            state.ammo = readyIndices.length - 1; 
        } else if (mode === 'volley') {
            // Fire all available
            cannonInput.volleyQueue = readyIndices.length;
            cannonInput.volleyTimer = 8; // Start immediately (will trigger > 8 check next frame? No set to 8 to trigger immediately)
            
            // Consume all
            readyIndices.forEach(idx => {
                state.reloads[idx] = stats.reloadTime;
            });
            state.ammo = 0;
        }
    }
