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
import { WeaponSystem } from "./WeaponSystem.js";
import { AbilitySystem } from "./AbilitySystem.js";
import { SpecialistAbilitySystem } from "./SpecialistAbilitySystem.js";
import { OPERATORS } from "../data/operators.js";

const PLAYER_RADIUS = 15;
const SAVE_INTERVAL = 1;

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

  constructor(canvas, profile = null, onGameOver = null) {
    this.#canvas = canvas;
    this.#renderer = new Renderer(canvas);
    this.#profile = profile;
    this.#onGameOver = typeof onGameOver === "function" ? onGameOver : () => {};
    this.#abilities = new AbilitySystem({
      onEnemyDefeated: (enemy) => this.#profile?.recordEnemyDefeat(enemy),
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
      this.#enemies = new EnemyManager(this.#enemyAssets, (enemy) => this.#abilities.onEnemyDefeated(enemy, this.#enemies));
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
    if (!this.#pendingCamera) {
      this.#player.x = this.#world.width / 2;
      this.#player.y = this.#world.height / 2;
    }
    this.#configureCharacter(this.#characterId);
    if (this.#enemyAssets) {
      this.#enemies = new EnemyManager(this.#enemyAssets, (enemy) => this.#abilities.onEnemyDefeated(enemy, this.#enemies), this.#mapSize.multiplier);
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
    this.#enemies = this.#enemyAssets ? new EnemyManager(this.#enemyAssets, (enemy) => this.#abilities.onEnemyDefeated(enemy, this.#enemies)) : null;
    this.#weapons.reset();
    this.#abilities.reset();
    this.#camera = new Camera();
  }

  update(deltaTime) {
    if (!this.#running) return;
    this.#player.update(this.#input, deltaTime, this.#world);
    this.#elapsedTime += deltaTime;
    const mouse = this.#input.mousePosition;
    const mouseWorldPosition = mouse
      ? { x: mouse.x + this.#camera.x, y: mouse.y + this.#camera.y }
      : null;
    if (mouseWorldPosition) {
      this.#player.setFacingAngle(
        Math.atan2(mouseWorldPosition.y - this.#player.y, mouseWorldPosition.x - this.#player.x),
        deltaTime,
      );
    }
    this.#abilities.update(this.#input, this.#player, this.#enemies, deltaTime, this.#world, mouseWorldPosition);
    this.#enemies?.update(this.#player, deltaTime, this.#world, this.#elapsedTime, this.#abilities.worldEffects ?? []);
    this.#weapons.update(this.#player, this.#enemies, deltaTime, mouseWorldPosition, this.#abilities.weaponModifiers);
    this.#camera.follow(this.#player, this.#renderer.width, this.#renderer.height, this.#world, deltaTime);
    this.#saveAccumulator += deltaTime;

    if (this.#player.health <= 0) {
      this.#running = false;
      this.#loop.stop();
      this.#input.detach();
      this.#session.clear();
      this.#onGameOver();
      return;
    }

    if (this.#saveAccumulator >= SAVE_INTERVAL) {
      this.#saveAccumulator %= SAVE_INTERVAL;
      this.#saveSession();
    }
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
      wave: this.#enemies?.wave ?? Math.min(100, Math.floor(this.#elapsedTime / 45) + 1),
      waveTimeRemaining: this.#enemies?.waveTimeRemaining ?? Math.max(0, 45 - (this.#elapsedTime % 45)),
      waveAnnouncementRemaining: this.#enemies?.announcementRemaining ?? 0,
      experience: this.#enemies?.experienceState ?? null,
    });
  }

  #configureCharacter(characterId) {
    const operator = OPERATORS.find((entry) => entry.id === characterId) ?? OPERATORS[0];
    this.#characterId = operator.id;
    this.#player.setOperator(operator);
    const onEnemyDefeated = (enemy) => this.#profile?.recordEnemyDefeat(enemy);
    this.#abilities = operator.id === "operator-01"
      ? new AbilitySystem({ onEnemyDefeated })
      : new SpecialistAbilitySystem(operator.id, { onEnemyDefeated });
    this.#weapons = new WeaponSystem({
      operatorId: operator.id,
      onWeaponUnlocked: (weapon) => this.#profile?.unlockWeapon(weapon),
      onEnemyDefeated: (record) => this.#abilities.onEnemyDefeated(record.enemy, this.#enemies),
    });
  }

  #saveSession() {
    if (!this.#running) return;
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
