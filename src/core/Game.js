import { Camera } from "./Camera.js";
import { GameLoop } from "./GameLoop.js";
import { Input } from "./Input.js";
import { Player } from "./Player.js";
import { Renderer } from "./Renderer.js";
import { GameSession } from "./GameSession.js";
import { createWorld, DEFAULT_MAP, DEFAULT_MAP_SIZE, resolveMap, resolveMapSize } from "../data/maps.js";
import { loadSoldierAssets } from "./SoldierSprite.js";
import { loadEnemyAssets } from "./EnemySprite.js";
import { EnemyManager } from "./EnemyManager.js";
import { AugmentLoadout, LEVEL_HEALTH } from "./Augments.js";
import { Enemy } from "./Enemy.js";
import { augmentPicker } from "../ui/AugmentPicker.js";
import { pauseMenu } from "../ui/PauseMenu.js";
import { scoreboard } from "../ui/Scoreboard.js";
import { WeaponSystem } from "./WeaponSystem.js";
import { AbilitySystem } from "./AbilitySystem.js";
import { SpecialistAbilitySystem } from "./SpecialistAbilitySystem.js";
import { OPERATORS } from "../data/operators.js";
import { RemoteInput } from "../net/RemoteInput.js";
import { createObstacles } from "../maps/obstacles.js";
import { showMapInfo } from "../ui/mapInfo.js";
import { bufferAbilityPresses, normalizeSlots } from "../ui/abilityHud.js";
import { settings } from "./Settings.js";
import { Vehicle, vehicleSpot } from "./Vehicle.js";

// No toque, a mira fica à frente do operador, na direção do joystick.
const TOUCH_AIM_DISTANCE = 240;

const PLAYER_RADIUS = 15;
const SAVE_INTERVAL = 1;
const SNAPSHOT_INTERVAL = 1 / 30;
const ALLY_SPAWN_OFFSET = 70;

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

// Entrada vazia: enquanto dirige, as habilidades do operador seguem recarregando
// (e os efeitos em andamento continuam), mas as teclas vão para o tanque.
const NO_INPUT = Object.freeze({
  isPressed: () => false, consumePressed: () => false, consumeReleased: () => false,
  peekPressed: () => false, pushPressed() {}, mousePosition: null, aimDirection: null, mouseWorldPosition: null,
});

export class Game {
  #input = new Input();
  #renderer;
  // Apertos de habilidade guardados perto do fim da recarga (por tecla).
  #abilityBuffers = {};
  #ultimateWasReady = null;
  #canvas;
  #spriteAssets = null;
  #enemyAssets = null;
  #enemies = null;
  #world = createWorld(DEFAULT_MAP_SIZE);
  #map = DEFAULT_MAP;
  #mapSize = DEFAULT_MAP_SIZE;
  #player = new Player(this.#world.width / 2, this.#world.height / 2);
  #camera = new Camera();
  #loop;
  #session = new GameSession();
  #running = false;
  #elapsedTime = 0;
  #saveAccumulator = 0;
  #pendingCamera = null;
  #pendingExperience = null;
  #characterId = "operator-01";
  #onGameOver;
  #profile;
  #weapons;
  #abilities;
  // Multijogador (anfitrião): o segundo operador e o canal para o convidado.
  #network = null;
  #remote = null;
  #snapshotTimer = 0;
  #snapshotSequence = 0;
  #lastWave = 1;
  // Aprimoramentos do operador local (cada nível do esquadrão dá uma escolha).
  #augments = new AugmentLoadout("host");
  #pendingAugments = null;
  #pendingScore = null;
  #paused = false;
  // Pausa pelo menu (Esc/P). No co-op vale para os dois operadores.
  #userPaused = false;
  // Placar (Tab): abates, mortes e dano de cada operador.
  #score = Game.#emptyScore();
  #alive = { host: true, guest: true };
  static #emptyScore() { return { host: { kills: 0, deaths: 0, damage: 0 }, guest: { kills: 0, deaths: 0, damage: 0 } }; }
  // Estruturas sólidas do mapa atual (null nos mapas sem colisão).
  #obstacles = null;
  // M3A3 Bradley estacionado no mapa (dirige quem tem "Motorista de Tanque").
  #vehicle = null;

  constructor(canvas, profile = null, onGameOver = null) {
    this.#canvas = canvas;
    this.#renderer = new Renderer(canvas);
    this.#profile = profile;
    this.#onGameOver = typeof onGameOver === "function" ? onGameOver : () => {};
    this.#abilities = new AbilitySystem({
      onEnemyDefeated: (enemy) => this.#progressProfile?.recordEnemyDefeat(enemy),
    });
    this.#configureCharacter(this.#characterId);
    this.#loop = new GameLoop({
      update: (deltaTime) => this.update(deltaTime),
      render: () => this.render(),
    });
    // Roubo de vida: todo dano causado volta como cura para quem acertou.
    Enemy.onDamaged = (enemy, amount, owner) => {
      if (!this.#running || !(amount > 0)) return;
      this.#score[owner === "guest" ? "guest" : "host"].damage += amount;
      if (owner === "guest") this.#remote?.augments.onDamageDealt(amount);
      else this.#augments.onDamageDealt(amount);
    };
    window.addEventListener("pagehide", this.#handlePageHide);
    document.addEventListener("visibilitychange", this.#handleVisibilityChange);
  }

  async loadAssets() {
    const results = await Promise.allSettled([loadSoldierAssets(), loadEnemyAssets()]);
    if (results[0].status === "fulfilled") {
      this.#spriteAssets = results[0].value;
      this.#player.setSpriteAssets(this.#spriteAssets);
    } else {
      console.error("Sprites do operador indisponíveis; será usado o visual reserva:", results[0].reason);
    }
    if (results[1].status === "fulfilled") {
      this.#enemyAssets = results[1].value;
      this.#enemies = new EnemyManager(this.#enemyAssets, this.#handleEnemyDefeated);
    } else {
      console.error("Sprites dos inimigos indisponíveis; sistema de inimigos desativado:", results[1].reason);
    }
    return results.every((result) => result.status === "fulfilled");
  }

  restoreSession() {
    const savedSession = this.#session.load();
    if (!savedSession) return false;
    this.#map = resolveMap(savedSession.mapId);
    this.#mapSize = resolveMapSize(savedSession.mapSizeId);
    this.#world = createWorld(this.#mapSize);
    this.#player.x = Math.max(PLAYER_RADIUS, Math.min(this.#world.width - PLAYER_RADIUS, savedSession.player.x));
    this.#player.y = Math.max(PLAYER_RADIUS, Math.min(this.#world.height - PLAYER_RADIUS, savedSession.player.y));
    this.#elapsedTime = savedSession.elapsedTime;
    this.#pendingExperience = savedSession.experience ?? null;
    this.#pendingAugments = savedSession.augments ?? null;
    this.#pendingScore = savedSession.score ?? null;
    this.#characterId = savedSession.characterId || "operator-01";
    this.#configureCharacter(this.#characterId);
    this.#pendingCamera = savedSession.camera;
    return true;
  }

  start(characterId = this.#characterId, mapId = this.#map.id, mapSizeId = this.#mapSize.id) {
    if (this.#running) return;
    if (typeof characterId === "string" && characterId.trim()) this.#characterId = characterId;
    this.#map = resolveMap(mapId);
    this.#mapSize = resolveMapSize(mapSizeId);
    this.#world = createWorld(this.#mapSize);
    this.#obstacles = createObstacles(this.#map.id, this.#world);
    this.#player.exitVehicle();
    this.#vehicle = new Vehicle(vehicleSpot(this.#world, this.#obstacles));
    showMapInfo(this.#map, this.#mapSize);
    if (!this.#pendingCamera) {
      this.#player.x = this.#world.width / 2;
      this.#player.y = this.#world.height / 2;
    }
    this.#obstacles?.resolveCircle(this.#player, this.#player.radius);
    this.#configureCharacter(this.#characterId);
    this.#augments = new AugmentLoadout("host", this.#characterId);
    if (this.#pendingAugments) this.#augments.restore(this.#pendingAugments, this.#player);
    this.#pendingAugments = null;
    // Placar zerado (ou o da partida retomada).
    this.#score = Game.#emptyScore();
    const saved = this.#pendingScore;
    if (saved) for (const key of ["kills", "deaths", "damage"]) if (Number.isFinite(saved[key])) this.#score.host[key] = saved[key];
    this.#pendingScore = null;
    this.#alive = { host: true, guest: true };
    this.#paused = false;
    this.#userPaused = false;
    pauseMenu.close();
    if (this.#remote) this.#placeRemote();
    if (this.#enemyAssets) {
      this.#enemies = new EnemyManager(this.#enemyAssets, this.#handleEnemyDefeated, this.#mapSize.multiplier);
      this.#enemies.setObstacles(this.#obstacles);
      this.#enemies.setBlockers([this.#vehicle]);
      if (this.#pendingExperience) this.#enemies.restoreExperience(this.#pendingExperience);
    }
    this.#pendingExperience = null;
    // Vida já com o bônus do nível (partida retomada) e cheia no começo.
    this.#augments.apply(this.#player, this.#abilities, this.#enemies?.level ?? 1);
    this.#player.heal(this.#player.maxHealth);
    this.#renderer.resize();

    if (this.#pendingCamera) {
      this.#camera.restore(this.#pendingCamera.x, this.#pendingCamera.y,
        this.#renderer.width, this.#renderer.height, this.#world);
      this.#pendingCamera = null;
    } else {
      this.#camera.snapTo(this.#player, this.#renderer.width, this.#renderer.height, this.#world);
    }

    this.#enemies?.spawnInitialWave(this.#player, this.#world);
    this.#input.attach(this.#canvas);
    this.#running = true;
    this.#loop.start();
  }

  // Inicia uma partida como anfitrião: o convidado controla o segundo operador.
  startHost({ characterId, mapId, mapSizeId, guestCharacterId, network }) {
    this.endSession();
    this.#network = network;
    this.#remote = this.#createRemoteSlot(guestCharacterId);
    this.start(characterId, mapId, mapSizeId);
  }

  receiveRemoteInput(message) {
    this.#remote?.input.apply(message);
  }

  // Escolha do convidado na tela de aprimoramentos ({ i: carta } ou { r: 1 } para rerrolar).
  receiveAugmentChoice(message) {
    const remote = this.#remote;
    if (!remote?.augments.offer) return;
    if (message.r) remote.augments.reroll();
    else if (Number.isInteger(message.i)) remote.augments.choose(message.i, remote.player);
  }

  // O convidado saiu: a partida continua apenas com o anfitrião.
  dropRemote() {
    this.#remote = null;
    this.#network = null;
  }

  get isMultiplayer() { return this.#network !== null; }
  get isPaused() { return this.#userPaused; }

  // Pausa/retoma pelo menu. A partida para de avançar, mas segue desenhada.
  setPaused(value) {
    if (!this.#running) return;
    const paused = value === true;
    if (paused === this.#userPaused) return;
    this.#userPaused = paused;
    if (paused) {
      this.#abilities.cancelCharge();
      this.#saveSession();
    }
  }

  // Números da partida para o menu de pausa.
  get pauseSummary() {
    return { wave: this.#enemies?.wave ?? 1, kills: this.#enemies?.kills ?? 0, elapsed: this.#elapsedTime, level: this.#enemies?.level ?? 1 };
  }

  // Resumo da partida salva (botão "Continuar" do menu principal).
  get savedSession() { return this.#session.summary(); }

  // Volta ao menu sem perder a partida: grava e libera o jogo para outra coisa.
  // O "Continuar" do menu retoma daqui.
  suspend() {
    if (this.#network) { this.endSession(); return; }
    this.endSession({ keepSaved: true });
  }

  // Partidas online não gravam progresso: no multijogador todos os operadores
  // ficam liberados, e isso não pode desbloquear nada no modo solo.
  get #progressProfile() { return this.#network ? null : this.#profile; }
  get isRunning() { return this.#running; }

  restart() {
    const selectedCharacter = this.#characterId;
    const selectedMapId = this.#map.id;
    const selectedMapSizeId = this.#mapSize.id;
    this.endSession();
    this.start(selectedCharacter, selectedMapId, selectedMapSizeId);
  }

  stop() {
    if (!this.#running) return;
    this.#saveSession();
    augmentPicker.close();
    augmentPicker.setWaiting(false);
    this.#abilities.cancelCharge();
    this.#running = false;
    this.#loop.stop();
    this.#input.detach();
  }

  endSession({ keepSaved = false } = {}) {
    this.stop();
    pauseMenu.close();
    scoreboard.close();
    this.#userPaused = false;
    this.#network = null;
    this.#remote = null;
    this.#snapshotTimer = 0;
    this.#lastWave = 1;
    this.#obstacles = null;
    this.#vehicle = null;
    if (!keepSaved) this.#session.clear();
    this.#elapsedTime = 0;
    this.#saveAccumulator = 0;
    this.#pendingCamera = null;
    this.#pendingExperience = null;
    this.#pendingAugments = null;
    this.#pendingScore = null;
    this.#augments = new AugmentLoadout("host");
    this.#paused = false;
    this.#characterId = "operator-01";
    this.#map = DEFAULT_MAP;
    this.#mapSize = DEFAULT_MAP_SIZE;
    this.#world = createWorld(this.#mapSize);
    this.#player = new Player(this.#world.width / 2, this.#world.height / 2, this.#spriteAssets);
    this.#configureCharacter(this.#characterId);
    this.#enemies = this.#enemyAssets ? new EnemyManager(this.#enemyAssets, this.#handleEnemyDefeated) : null;
    this.#weapons.reset();
    this.#abilities.reset();
    this.#camera = new Camera();
  }

  update(deltaTime) {
    if (!this.#running) return;
    // Pausa pelo menu: nada avança (no co-op o convidado continua recebendo o estado).
    if (this.#userPaused) {
      if (this.#remote) this.#sendSnapshot(deltaTime);
      return;
    }
    // Alguém escolhendo aprimoramento: a partida fica parada para todos.
    if (this.#updateAugmentChoice()) {
      if (this.#remote) this.#sendSnapshot(deltaTime);
      return;
    }
    const squadLevel = this.#enemies?.level ?? 1;
    this.#augments.apply(this.#player, this.#abilities, squadLevel);
    if (this.#remote) this.#remote.augments.apply(this.#remote.player, this.#remote.abilities, squadLevel);
    const localAlive = this.#player.health > 0;
    const hostDriving = this.#player.inVehicle;
    if (localAlive && !hostDriving) {
      this.#player.update(this.#input, deltaTime, this.#world);
      this.#obstacles?.resolveCircle(this.#player, this.#player.radius);
    }
    this.#elapsedTime += deltaTime;
    const mouse = this.#input.mousePosition;
    const aim = this.#input.aimDirection;
    const mouseWorldPosition = mouse
      ? { x: mouse.x + this.#camera.x, y: mouse.y + this.#camera.y }
      : aim ? { x: this.#player.x + aim.x * TOUCH_AIM_DISTANCE, y: this.#player.y + aim.y * TOUCH_AIM_DISTANCE } : null;
    // A mira (arma) é definida uma única vez por quadro, pelo WeaponSystem:
    // alvo travado ou, sem alvo, o cursor. Antes o cursor e o alvo disputavam
    // a direção a cada quadro e o operador "tremia" entre os dois.
    if (localAlive && hostDriving) {
      // Dirigindo: Q Z X C V são do tanque; as do operador só recarregam.
      this.#abilities.update(NO_INPUT, this.#player, this.#enemies, deltaTime, this.#world, mouseWorldPosition);
    } else if (localAlive) {
      const slots = normalizeSlots(this.#abilities.hudState, this.#player.operatorId);
      bufferAbilityPresses(this.#input, slots, this.#abilityBuffers, deltaTime, (key) => this.#renderer.abilityHud.deny(key));
      // Ultimate disparada no quadro anterior: tremor forte e curto.
      const ultimate = slots.find((slot) => slot.key === "V");
      if (ultimate) {
        if (this.#ultimateWasReady === true && !ultimate.ready) this.#camera.shake(6, 0.35);
        this.#ultimateWasReady = ultimate.ready;
      }
      this.#abilities.update(this.#input, this.#player, this.#enemies, deltaTime, this.#world, mouseWorldPosition);
      // Habilidades de deslocamento (fenda, investida) não podem terminar dentro de um prédio.
      this.#obstacles?.resolveCircle(this.#player, this.#player.radius);
    }
    const remote = this.#remote;
    if (remote) this.#updateRemote(deltaTime);
    this.#updateVehicle(deltaTime, mouseWorldPosition);
    const players = remote ? [this.#player, remote.player] : this.#player;
    const worldEffects = remote
      ? [...(this.#abilities.worldEffects ?? []), ...(remote.abilities.worldEffects ?? [])]
      : this.#abilities.worldEffects ?? [];
    this.#enemies?.update(players, deltaTime, this.#world, this.#elapsedTime, worldEffects);
    // Empurrões de inimigos não tiram o motorista de dentro do tanque.
    this.#syncDrivers();
    // Poções: o efeito vai para quem bebeu.
    for (const pickup of this.#enemies?.takePotionPickups() ?? []) {
      const loadout = pickup.player === this.#player ? this.#augments : remote?.augments;
      loadout?.addBuff(pickup.id);
    }
    this.#trackDeaths();
    // Cada nível do esquadrão vale uma escolha de aprimoramento para cada operador.
    const levelUps = this.#enemies?.takeLevelUps() ?? 0;
    if (levelUps > 0) {
      this.#augments.addLevels(levelUps);
      remote?.augments.addLevels(levelUps);
      // Cada nível: +10 de vida máxima, que já chega cheia.
      const level = this.#enemies?.level ?? 1;
      this.#augments.apply(this.#player, this.#abilities, level);
      this.#player.heal(LEVEL_HEALTH * levelUps);
      if (remote) {
        remote.augments.apply(remote.player, remote.abilities, level);
        remote.player.heal(LEVEL_HEALTH * levelUps);
      }
    }
    // Núcleo Estelar recolhido (elite): escolha extra para cada operador.
    const bonusPicks = this.#enemies?.takeBonusPicks() ?? 0;
    if (bonusPicks > 0) {
      this.#augments.addBonus(bonusPicks);
      remote?.augments.addBonus(bonusPicks);
    }
    this.#weapons.update(this.#player, this.#enemies, deltaTime, mouseWorldPosition,
      localAlive && !this.#player.inVehicle ? { ...this.#augments.weaponModifiers(this.#abilities.weaponModifiers, this.#player), aimMode: settings.get("weaponAim") } : { paused: true });
    this.#augments.update(deltaTime, this.#player, this.#enemies);
    if (remote) {
      const remoteAlive = remote.player.health > 0;
      remote.weapons.update(remote.player, this.#enemies, deltaTime, remote.input.mouseWorldPosition,
        remoteAlive && !remote.player.inVehicle ? { ...remote.augments.weaponModifiers(remote.abilities.weaponModifiers, remote.player), aimMode: remote.input.aimMode } : { paused: true });
      remote.augments.update(deltaTime, remote.player, this.#enemies);
      // Se uma habilidade moveu o aliado (teleporte, investida), o convidado precisa
      // adotar a posição do anfitrião: a "época" avisa que a posição dele ficou velha.
      if (Math.hypot(remote.player.x - remote.anchorX, remote.player.y - remote.anchorY) > 0.5) remote.epoch += 1;
    }
    const cameraTarget = !localAlive && remote?.player.health > 0 ? remote.player : this.#player;
    if (this.#player.consumeHurt()) this.#camera.shake(4.5, 0.22);
    if (this.#vehicle?.consumeHurt() && this.#player.inVehicle) this.#camera.shake(2.5, 0.12);
    this.#camera.follow(cameraTarget, this.#renderer.width, this.#renderer.height, this.#world, deltaTime);
    this.#saveAccumulator += deltaTime;

    const squadDown = remote ? this.#player.health <= 0 && remote.player.health <= 0 : this.#player.health <= 0;
    if (squadDown) {
      this.#running = false;
      this.#loop.stop();
      this.#input.detach();
      this.#session.clear();
      this.#network?.onGameOver?.({ wave: this.#enemies?.wave ?? 1, kills: this.#enemies?.kills ?? 0, elapsed: this.#elapsedTime });
      this.#onGameOver();
      return;
    }

    if (remote) {
      this.#reviveFallenOnNewWave();
      this.#sendSnapshot(deltaTime);
    }

    if (this.#saveAccumulator >= SAVE_INTERVAL) {
      this.#saveAccumulator %= SAVE_INTERVAL;
      this.#saveSession();
    }
  }

  #createRemoteSlot(characterId) {
    const operator = OPERATORS.find((entry) => entry.id === characterId) ?? OPERATORS[0];
    const slot = {
      characterId: operator.id,
      player: new Player(0, 0, this.#spriteAssets, operator),
      input: new RemoteInput(),
      abilities: operator.id === "operator-01" ? new AbilitySystem({ owner: "guest" }) : new SpecialistAbilitySystem(operator.id, { owner: "guest" }),
      augments: new AugmentLoadout("guest", operator.id),
      weapons: null,
      epoch: 0,
      moving: false,
      anchorX: 0,
      anchorY: 0,
    };
    slot.weapons = new WeaponSystem({
      operatorId: operator.id,
      owner: "guest",
      onEnemyDefeated: (record) => slot.abilities.onEnemyDefeated(record.enemy, this.#enemies),
    });
    return slot;
  }

  #placeRemote() {
    const player = this.#remote.player;
    player.x = clamp(this.#player.x + ALLY_SPAWN_OFFSET, PLAYER_RADIUS, this.#world.width - PLAYER_RADIUS);
    player.y = clamp(this.#player.y, PLAYER_RADIUS, this.#world.height - PLAYER_RADIUS);
    this.#obstacles?.resolveCircle(player, player.radius);
    this.#remote.epoch += 1;
  }

  #updateRemote(deltaTime) {
    const remote = this.#remote;
    const player = remote.player;
    const report = remote.input.takeReport();
    if (remote.input.consumePressed("KeyF")) this.#toggleVehicle(player, "guest");
    const driving = player.inVehicle;
    if (player.health <= 0) {
      player.updateRemote(deltaTime, false);
      remote.anchorX = player.x;
      remote.anchorY = player.y;
      return;
    }
    if (report && report.epoch === remote.epoch) {
      if (driving) {
        // Dirigindo: a posição é a do tanque, simulado aqui no anfitrião.
        remote.moving = false;
      } else if (player.movementLocked) {
        // Ancorado: o convidado não pode andar; força a volta para a posição atual.
        if (Math.hypot(report.x - player.x, report.y - player.y) > 1) remote.epoch += 1;
        remote.moving = false;
      } else {
        player.x = clamp(report.x, PLAYER_RADIUS, this.#world.width - PLAYER_RADIUS);
        player.y = clamp(report.y, PLAYER_RADIUS, this.#world.height - PLAYER_RADIUS);
        this.#obstacles?.resolveCircle(player, player.radius);
        remote.moving = report.moving;
      }
    }
    remote.anchorX = player.x;
    remote.anchorY = player.y;
    player.updateRemote(deltaTime, remote.moving);
    const mouse = remote.input.mouseWorldPosition;
    remote.buffers ??= {};
    if (!driving) bufferAbilityPresses(remote.input, normalizeSlots(remote.abilities.hudState, player.operatorId), remote.buffers, deltaTime);
    remote.abilities.update(driving ? NO_INPUT : remote.input, player, this.#enemies, deltaTime, this.#world, mouse);
    this.#obstacles?.resolveCircle(player, player.radius);
  }

  // ---------- Bradley ----------

  #driverOf(vehicle) {
    if (vehicle.driver === "host") return this.#player;
    if (vehicle.driver === "guest") return this.#remote?.player ?? null;
    return null;
  }

  // F perto do tanque: entra (com o aprimoramento) ou sai.
  #toggleVehicle(player, who) {
    const vehicle = this.#vehicle;
    if (!vehicle) return;
    if (vehicle.driver === who) { this.#exitVehicle(player, who); return; }
    const loadout = who === "host" ? this.#augments : this.#remote?.augments;
    if (!loadout?.canDriveTank || !vehicle.canEnter(player)) return;
    vehicle.driver = who;
    vehicle.entries += 1;
    player.enterVehicle(vehicle);
    if (who === "guest" && this.#remote) {
      this.#remote.epoch += 1;
      this.#remote.anchorX = player.x;
      this.#remote.anchorY = player.y;
    }
  }

  #exitVehicle(player, who, { ejected = false } = {}) {
    const vehicle = this.#vehicle;
    if (vehicle?.driver === who) vehicle.driver = null;
    player.exitVehicle();
    const spot = this.#exitSpot(vehicle ?? player);
    player.x = spot.x; player.y = spot.y;
    this.#obstacles?.resolveCircle(player, player.radius);
    // Ejetado da explosão: alguns segundos sem levar dano.
    if (ejected) player.protect(2);
    if (who === "guest" && this.#remote) {
      this.#remote.epoch += 1;
      this.#remote.anchorX = player.x;
      this.#remote.anchorY = player.y;
    }
  }

  // Desce pela lateral do casco (ou pelo primeiro lado livre).
  #exitSpot(vehicle) {
    const hull = vehicle.hull ?? 0;
    const distance = (vehicle.radius ?? 0) + PLAYER_RADIUS + 8;
    for (const offset of [-Math.PI / 2, Math.PI / 2, Math.PI, 0, -Math.PI / 4, Math.PI / 4, -Math.PI * 0.75, Math.PI * 0.75]) {
      const x = vehicle.x + Math.cos(hull + offset) * distance;
      const y = vehicle.y + Math.sin(hull + offset) * distance;
      if (x < PLAYER_RADIUS || y < PLAYER_RADIUS || x > this.#world.width - PLAYER_RADIUS || y > this.#world.height - PLAYER_RADIUS) continue;
      if (!this.#obstacles?.pointBlocked(x, y)) return { x, y };
    }
    return { x: vehicle.x, y: vehicle.y + distance };
  }

  #updateVehicle(deltaTime, mouseWorldPosition) {
    const vehicle = this.#vehicle;
    if (!vehicle) return;
    const remote = this.#remote;
    if (this.#input.consumePressed("KeyF")) this.#toggleVehicle(this.#player, "host");
    let driver = this.#driverOf(vehicle);
    // Motorista caiu ou saiu da partida: o tanque fica livre.
    if (vehicle.driver && (!driver || driver.health <= 0)) {
      if (driver) this.#exitVehicle(driver, vehicle.driver); else vehicle.driver = null;
      driver = null;
    }
    const who = vehicle.driver;
    const host = who === "host"; const guest = who === "guest";
    const loadout = host ? this.#augments : guest ? remote?.augments : null;
    const result = vehicle.update(deltaTime, {
      input: host ? this.#input : guest ? remote.input : NO_INPUT,
      wave: this.#enemies?.wave ?? 1,
      enemyManager: this.#enemies, obstacles: this.#obstacles, world: this.#world,
      mouse: host ? mouseWorldPosition : guest ? remote.input.mouseWorldPosition : null,
      aimMode: host ? settings.get("weaponAim") : guest ? remote.input.aimMode : "auto",
      owner: who, damage: loadout?.vehicleDamageMultiplier ?? 1,
    });
    if (driver) { driver.x = vehicle.x; driver.y = vehicle.y; }
    if (result === "destroyed" && driver) {
      this.#exitVehicle(driver, who, { ejected: true });
      if (host) this.#camera.shake(10, 0.5);
    }
    if (guest && remote?.player.inVehicle) { remote.anchorX = remote.player.x; remote.anchorY = remote.player.y; }
    // O tanque é sólido para quem está a pé.
    if (vehicle.destroyed) return;
    for (const player of [this.#player, remote?.player]) {
      if (!player || player.inVehicle || player.health <= 0) continue;
      const dx = player.x - vehicle.x; const dy = player.y - vehicle.y;
      const minimum = vehicle.radius + player.radius;
      const distance = Math.hypot(dx, dy);
      if (distance >= minimum) continue;
      player.x = vehicle.x + (distance > 0.01 ? dx / distance : 1) * minimum;
      player.y = vehicle.y + (distance > 0.01 ? dy / distance : 0) * minimum;
      this.#obstacles?.resolveCircle(player, player.radius);
    }
  }

  #syncDrivers() {
    const vehicle = this.#vehicle;
    const driver = vehicle && this.#driverOf(vehicle);
    if (!driver) return;
    driver.x = vehicle.x; driver.y = vehicle.y;
    if (vehicle.driver === "guest" && this.#remote) { this.#remote.anchorX = driver.x; this.#remote.anchorY = driver.y; }
  }

  // No co-op, quem caiu volta ao lado do aliado no início da wave seguinte.
  #reviveFallenOnNewWave() {
    const wave = this.#enemies?.wave ?? 1;
    if (wave === this.#lastWave) return;
    this.#lastWave = wave;
    const remote = this.#remote;
    const pairs = [[this.#player, remote.player], [remote.player, this.#player]];
    for (const [fallen, partner] of pairs) {
      if (fallen.health > 0 || partner.health <= 0) continue;
      fallen.restoreVitals(fallen.maxHealth, 0);
      fallen.x = clamp(partner.x + ALLY_SPAWN_OFFSET, PLAYER_RADIUS, this.#world.width - PLAYER_RADIUS);
      fallen.y = clamp(partner.y, PLAYER_RADIUS, this.#world.height - PLAYER_RADIUS);
      this.#obstacles?.resolveCircle(fallen, fallen.radius);
      if (fallen === remote.player) {
        remote.epoch += 1;
        remote.anchorX = fallen.x;
        remote.anchorY = fallen.y;
      }
    }
  }

  #sendSnapshot(deltaTime) {
    this.#snapshotTimer += deltaTime;
    if (this.#snapshotTimer < SNAPSHOT_INTERVAL) return;
    this.#snapshotTimer = 0;
    const remote = this.#remote;
    this.#network?.sendState({
      t: "s",
      n: ++this.#snapshotSequence,
      host: { pl: this.#player.netState, w: this.#weapons.netState, a: this.#abilities.netState, au: this.#augments.netState },
      guest: { pl: remote.player.netState, w: remote.weapons.netState, a: remote.abilities.netState, ep: remote.epoch, au: remote.augments.netState, of: remote.augments.offerWire },
      sc: ["host", "guest"].map((who) => [this.#score[who].kills, this.#score[who].deaths, Math.round(this.#score[who].damage)]),
      pz: this.#paused || this.#userPaused,
      pp: this.#userPaused ? 1 : 0,
      vh: this.#vehicle?.netState ?? null,
      // Só os inimigos perto do convidado (ou do anfitrião, se o convidado caiu e está assistindo).
      en: this.#enemies?.netStateFor(remote.player.health > 0 ? remote.player : this.#player) ?? null,
    });
  }

  // Conta uma morte cada vez que um operador cai (para o placar).
  #trackDeaths() {
    const entries = [["host", this.#player]];
    if (this.#remote) entries.push(["guest", this.#remote.player]);
    for (const [who, player] of entries) {
      const alive = player.health > 0;
      if (this.#alive[who] && !alive) this.#score[who].deaths += 1;
      this.#alive[who] = alive;
    }
  }

  // Placar do Tab: um registro por operador, com aprimoramentos e poções ativas.
  get scoreboard() {
    const entry = (who, player, augments, characterId, self) => ({
      self, characterId, alive: player.health > 0, health: player.health, maxHealth: player.maxHealth,
      kills: this.#score[who].kills, deaths: this.#score[who].deaths, damage: this.#score[who].damage,
      augments: augments.summary, buffs: augments.buffs, rerolls: augments.rerolls,
    });
    const players = [entry("host", this.#player, this.#augments, this.#characterId, true)];
    if (this.#remote) players.push(entry("guest", this.#remote.player, this.#remote.augments, this.#remote.characterId, false));
    return {
      mapName: this.#map.name, wave: this.#enemies?.wave ?? 1, elapsed: this.#elapsedTime,
      level: this.#enemies?.level ?? 1, kills: this.#enemies?.kills ?? 0, players,
    };
  }

  #handleEnemyDefeated = (enemy) => {
    if (!enemy.summoned) this.#score[enemy.lastHitBy === "guest" ? "guest" : "host"].kills += 1;
    this.#abilities.onEnemyDefeated(enemy, this.#enemies);
    this.#remote?.abilities.onEnemyDefeated(enemy, this.#enemies);
    // Efeitos de abate (cura, explosão) são de quem acertou por último.
    if (enemy.lastHitBy === "guest" && this.#remote) this.#remote.augments.onKill(enemy, this.#remote.player, this.#enemies);
    else this.#augments.onKill(enemy, this.#player, this.#enemies);
    // Derrubar um chefe dá uma rerrolagem e uma escolha extra com carta Prismática garantida.
    if (enemy.type === "boss") {
      this.#augments.grantReroll();
      this.#remote?.augments.grantReroll();
      this.#augments.addBonus(1, "boss");
      this.#remote?.augments.addBonus(1, "boss");
    }
  };

  // Sorteia as cartas de quem tem nível pendente e mostra a escolha local.
  // Devolve true enquanto alguém do esquadrão estiver escolhendo.
  #updateAugmentChoice() {
    const level = this.#enemies?.level ?? 1;
    const local = this.#augments;
    const remote = this.#remote?.augments ?? null;
    if (!local.offer && local.pending > 0) local.rollOffer(level);
    if (remote && !remote.offer && remote.pending > 0) remote.rollOffer(level);
    if (local.offer) this.#showLocalPicker();
    else augmentPicker.close();
    augmentPicker.setWaiting(Boolean(!local.offer && remote?.offer));
    this.#paused = Boolean(local.offer || remote?.offer);
    return this.#paused;
  }

  #showLocalPicker() {
    const loadout = this.#augments;
    augmentPicker.open({
      level: loadout.offerLevel, cards: loadout.offerCards(), rerolls: loadout.rerolls, owned: loadout.summary, synergies: loadout.synergies, bonus: loadout.offerBonus,
    }, {
      onPick: (index) => {
        if (loadout !== this.#augments || !loadout.offer) return;
        loadout.choose(index, this.#player);
        augmentPicker.close();
      },
      onReroll: () => {
        if (loadout === this.#augments && loadout.reroll()) this.#showLocalPicker();
      },
    });
  }

  render() {
    this.#renderer.render({
      world: this.#world,
      map: this.#map,
      player: this.#player,
      enemies: this.#enemies,
      weapons: this.#weapons,
      abilities: this.#abilities,
      camera: this.#camera,
      elapsedTime: this.#elapsedTime,
      enemyCount: this.#enemies?.count ?? 0,
      kills: this.#enemies?.kills ?? 0,
      wave: this.#enemies?.wave ?? 1,
      waveInfo: this.#enemies?.waveInfo ?? null,
      waveAnnouncementRemaining: this.#enemies?.announcementRemaining ?? 0,
      experience: this.#enemies?.experienceState ?? null,
      allies: this.#remote ? [{ player: this.#remote.player, weapons: this.#remote.weapons, abilities: this.#remote.abilities, augments: this.#remote.augments, label: "ALIADO" }] : [],
      squad: this.#remote !== null,
      augments: this.#augments,
      vehicle: this.#vehicle,
      canDrive: this.#augments.canDriveTank,
    });
  }

  #configureCharacter(characterId) {
    const operator = OPERATORS.find((entry) => entry.id === characterId) ?? OPERATORS[0];
    this.#characterId = operator.id;
    this.#player.setOperator(operator);
    this.#abilityBuffers = {};
    this.#ultimateWasReady = null;
    const onEnemyDefeated = (enemy) => this.#progressProfile?.recordEnemyDefeat(enemy);
    this.#abilities = operator.id === "operator-01"
      ? new AbilitySystem({ onEnemyDefeated })
      : new SpecialistAbilitySystem(operator.id, { onEnemyDefeated });
    this.#weapons = new WeaponSystem({
      operatorId: operator.id,
      onWeaponUnlocked: (weapon) => this.#progressProfile?.unlockWeapon(weapon),
      onEnemyDefeated: (record) => this.#abilities.onEnemyDefeated(record.enemy, this.#enemies),
    });
  }

  #saveSession() {
    // Partidas online não são retomadas ao recarregar a página.
    if (!this.#running || this.#network) return;
    this.#session.save({
      elapsedTime: this.#elapsedTime,
      characterId: this.#characterId,
      mapId: this.#map.id,
      mapSizeId: this.#mapSize.id,
      experience: this.#enemies?.experienceSnapshot ?? null,
      augments: this.#augments.serialize(this.#player),
      score: this.#score.host,
      player: this.#player,
      camera: this.#camera,
    });
  }

  #handlePageHide = () => this.#saveSession();
  #handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") this.#saveSession();
  };
}
