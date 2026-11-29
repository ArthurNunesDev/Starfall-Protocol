import { Camera } from "./Camera.js";
import { GameLoop } from "./GameLoop.js";
import { Input } from "./Input.js";
import { MAX_HEALTH, Player } from "./Player.js";
import { Renderer } from "./Renderer.js";
import { GameSession } from "./GameSession.js";
import { createWorld, DEFAULT_MAP, DEFAULT_MAP_SIZE, resolveMap, resolveMapSize } from "../data/maps.js";
import { loadSoldierAssets } from "./SoldierSprite.js";
import { loadEnemyAssets } from "./EnemySprite.js";
import { EnemyManager, levelDamageMultiplier } from "./EnemyManager.js";
import { WeaponSystem } from "./WeaponSystem.js";
import { AbilitySystem } from "./AbilitySystem.js";
import { SpecialistAbilitySystem } from "./SpecialistAbilitySystem.js";
import { OPERATORS } from "../data/operators.js";
import { RemoteInput } from "../net/RemoteInput.js";
import { createObstacles } from "../maps/obstacles.js";
import { showMapInfo } from "../ui/mapInfo.js";

// Cada nível do esquadrão cura um pouco os operadores vivos.
const LEVEL_UP_HEAL = 2;

// Soma o bônus de dano do nível aos modificadores da arma.
function withLevelBonus(modifiers, level) {
  return { ...modifiers, damage: (modifiers.damage ?? 1) * levelDamageMultiplier(level) };
}

// No toque, a mira fica à frente do operador, na direção do joystick.
const TOUCH_AIM_DISTANCE = 240;

const PLAYER_RADIUS = 15;
const SAVE_INTERVAL = 1;
const SNAPSHOT_INTERVAL = 1 / 30;
const ALLY_SPAWN_OFFSET = 70;

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

export class Game {
  #input = new Input();
  #renderer;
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
  // Estruturas sólidas do mapa atual (null nos mapas sem colisão).
  #obstacles = null;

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
    showMapInfo(this.#map, this.#mapSize);
    if (!this.#pendingCamera) {
      this.#player.x = this.#world.width / 2;
      this.#player.y = this.#world.height / 2;
    }
    this.#obstacles?.resolveCircle(this.#player, this.#player.radius);
    this.#configureCharacter(this.#characterId);
    if (this.#remote) this.#placeRemote();
    if (this.#enemyAssets) {
      this.#enemies = new EnemyManager(this.#enemyAssets, this.#handleEnemyDefeated, this.#mapSize.multiplier);
      this.#enemies.setObstacles(this.#obstacles);
      if (this.#pendingExperience) this.#enemies.restoreExperience(this.#pendingExperience);
    }
    this.#pendingExperience = null;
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

  // O convidado saiu: a partida continua apenas com o anfitrião.
  dropRemote() {
    this.#remote = null;
    this.#network = null;
  }

  get isMultiplayer() { return this.#network !== null; }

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
    this.#abilities.cancelCharge();
    this.#running = false;
    this.#loop.stop();
    this.#input.detach();
  }

  endSession() {
    this.stop();
    this.#network = null;
    this.#remote = null;
    this.#snapshotTimer = 0;
    this.#lastWave = 1;
    this.#obstacles = null;
    this.#session.clear();
    this.#elapsedTime = 0;
    this.#saveAccumulator = 0;
    this.#pendingCamera = null;
    this.#pendingExperience = null;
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
    const localAlive = this.#player.health > 0;
    if (localAlive) {
      this.#player.update(this.#input, deltaTime, this.#world);
      this.#obstacles?.resolveCircle(this.#player, this.#player.radius);
    }
    this.#elapsedTime += deltaTime;
    const mouse = this.#input.mousePosition;
    const aim = this.#input.aimDirection;
    const mouseWorldPosition = mouse
      ? { x: mouse.x + this.#camera.x, y: mouse.y + this.#camera.y }
      : aim ? { x: this.#player.x + aim.x * TOUCH_AIM_DISTANCE, y: this.#player.y + aim.y * TOUCH_AIM_DISTANCE } : null;
    if (mouseWorldPosition && localAlive) {
      this.#player.setFacingAngle(
        Math.atan2(mouseWorldPosition.y - this.#player.y, mouseWorldPosition.x - this.#player.x),
        deltaTime,
      );
    }
    if (localAlive) {
      this.#abilities.update(this.#input, this.#player, this.#enemies, deltaTime, this.#world, mouseWorldPosition);
      // Habilidades de deslocamento (fenda, investida) não podem terminar dentro de um prédio.
      this.#obstacles?.resolveCircle(this.#player, this.#player.radius);
    }
    const remote = this.#remote;
    if (remote) this.#updateRemote(deltaTime);
    const players = remote ? [this.#player, remote.player] : this.#player;
    const worldEffects = remote
      ? [...(this.#abilities.worldEffects ?? []), ...(remote.abilities.worldEffects ?? [])]
      : this.#abilities.worldEffects ?? [];
    this.#enemies?.update(players, deltaTime, this.#world, this.#elapsedTime, worldEffects);
    const levelUps = this.#enemies?.takeLevelUps() ?? 0;
    if (levelUps > 0) {
      for (const member of remote ? [this.#player, remote.player] : [this.#player]) {
        if (member.health > 0) member.health = Math.min(MAX_HEALTH, member.health + LEVEL_UP_HEAL * levelUps);
      }
    }
    const level = this.#enemies?.level ?? 1;
    this.#weapons.update(this.#player, this.#enemies, deltaTime, mouseWorldPosition,
      localAlive ? withLevelBonus(this.#abilities.weaponModifiers, level) : { paused: true });
    if (remote) {
      const remoteAlive = remote.player.health > 0;
      remote.weapons.update(remote.player, this.#enemies, deltaTime, remote.input.mouseWorldPosition,
        remoteAlive ? withLevelBonus(remote.abilities.weaponModifiers, level) : { paused: true });
      // Se uma habilidade moveu o aliado (teleporte, investida), o convidado precisa
      // adotar a posição do anfitrião: a "época" avisa que a posição dele ficou velha.
      if (Math.hypot(remote.player.x - remote.anchorX, remote.player.y - remote.anchorY) > 0.5) remote.epoch += 1;
    }
    const cameraTarget = !localAlive && remote?.player.health > 0 ? remote.player : this.#player;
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
      abilities: operator.id === "operator-01" ? new AbilitySystem() : new SpecialistAbilitySystem(operator.id),
      weapons: null,
      epoch: 0,
      moving: false,
      anchorX: 0,
      anchorY: 0,
    };
    slot.weapons = new WeaponSystem({
      operatorId: operator.id,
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
    if (player.health <= 0) {
      player.updateRemote(deltaTime, false);
      remote.anchorX = player.x;
      remote.anchorY = player.y;
      return;
    }
    if (report && report.epoch === remote.epoch) {
      if (player.movementLocked) {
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
    if (mouse) player.setFacingAngle(Math.atan2(mouse.y - player.y, mouse.x - player.x), deltaTime);
    remote.abilities.update(remote.input, player, this.#enemies, deltaTime, this.#world, mouse);
    this.#obstacles?.resolveCircle(player, player.radius);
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
      fallen.restoreVitals(MAX_HEALTH, 0);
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
      host: { pl: this.#player.netState, w: this.#weapons.netState, a: this.#abilities.netState },
      guest: { pl: remote.player.netState, w: remote.weapons.netState, a: remote.abilities.netState, ep: remote.epoch },
      en: this.#enemies?.netState ?? null,
    });
  }

  #handleEnemyDefeated = (enemy) => {
    this.#abilities.onEnemyDefeated(enemy, this.#enemies);
    this.#remote?.abilities.onEnemyDefeated(enemy, this.#enemies);
  };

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
      allies: this.#remote ? [{ player: this.#remote.player, weapons: this.#remote.weapons, abilities: this.#remote.abilities, label: "ALIADO" }] : [],
      squad: this.#remote !== null,
    });
  }

  #configureCharacter(characterId) {
    const operator = OPERATORS.find((entry) => entry.id === characterId) ?? OPERATORS[0];
    this.#characterId = operator.id;
    this.#player.setOperator(operator);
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
      player: this.#player,
      camera: this.#camera,
    });
  }

  #handlePageHide = () => this.#saveSession();
  #handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") this.#saveSession();
  };
}
