import { Camera } from "../core/Camera.js";
import { GameLoop } from "../core/GameLoop.js";
import { Input } from "../core/Input.js";
import { Player } from "../core/Player.js";
import { Renderer } from "../core/Renderer.js";
import { normalizeSlots } from "../ui/abilityHud.js";
import { settings } from "../core/Settings.js";
import { EnemyManager } from "../core/EnemyManager.js";
import { WeaponSystem } from "../core/WeaponSystem.js";
import { AbilitySystem } from "../core/AbilitySystem.js";
import { SpecialistAbilitySystem } from "../core/SpecialistAbilitySystem.js";
import { loadSoldierAssets } from "../core/SoldierSprite.js";
import { loadEnemyAssets } from "../core/EnemySprite.js";
import { OPERATORS } from "../data/operators.js";
import { createWorld, resolveMap, resolveMapSize } from "../data/maps.js";
import { smoothTowards } from "./wire.js";
import { createObstacles } from "../maps/obstacles.js";
import { showMapInfo } from "../ui/mapInfo.js";
import { AugmentLoadout } from "../core/Augments.js";
import { pauseMenu } from "../ui/PauseMenu.js";
import { augmentPicker } from "../ui/AugmentPicker.js";
import { Vehicle, vehicleSpot } from "../core/Vehicle.js";

const MOVEMENT_KEYS = Object.freeze(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"]);
const ABILITY_KEYS = Object.freeze(["KeyQ", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyF"]);
const ALLY_SNAP_DISTANCE = 160;
const SELF_CORRECTION_DISTANCE = 220;

function createSlot(characterId, spriteAssets) {
  const operator = OPERATORS.find((entry) => entry.id === characterId) ?? OPERATORS[0];
  return {
    characterId: operator.id,
    player: new Player(0, 0, spriteAssets, operator),
    weapons: new WeaponSystem({ operatorId: operator.id }),
    abilities: operator.id === "operator-01" ? new AbilitySystem() : new SpecialistAbilitySystem(operator.id),
    augments: new AugmentLoadout("remote", operator.id),
  };
}

// Partida do convidado: não simula inimigos nem combate. Prevê apenas o próprio
// movimento (para o controle responder na hora) e desenha o estado vindo do anfitrião.
export class GuestGame {
  #canvas;
  #renderer;
  #input = new Input();
  #camera = new Camera();
  #loop;
  #spriteAssets = null;
  #enemyAssets = null;
  #world = null;
  #map = null;
  #self = null;
  #ally = null;
  #allyTarget = null;
  #enemies = null;
  #network = null;
  #epoch = 0;
  #synced = false;
  #pendingSnapshot = null;
  #lastSequence = 0;
  #running = false;
  #obstacles = null;
  // Cópia do Bradley do anfitrião (só desenha).
  #vehicle = null;
  // Aprimoramentos: oferta vinda do anfitrião e pausa do esquadrão.
  #offer = null;
  #paused = false;
  // Pausa pelo menu (de qualquer um dos dois); o anfitrião avisa no snapshot.
  #menuPaused = false;
  // Placar vindo do anfitrião: [abates, mortes, dano] do anfitrião e do convidado.
  #score = [[0, 0, 0], [0, 0, 0]];

  constructor(canvas) {
    this.#canvas = canvas;
    this.#renderer = new Renderer(canvas);
    this.#loop = new GameLoop({
      update: (deltaTime) => this.update(deltaTime),
      render: () => this.render(),
    });
  }

  async loadAssets() {
    const [soldier, enemies] = await Promise.allSettled([loadSoldierAssets(), loadEnemyAssets()]);
    this.#spriteAssets = soldier.status === "fulfilled" ? soldier.value : null;
    this.#enemyAssets = enemies.status === "fulfilled" ? enemies.value : null;
  }

  get isRunning() { return this.#running; }

  start({ mapId, mapSizeId, hostCharacterId, guestCharacterId, network }) {
    this.endSession();
    const mapSize = resolveMapSize(mapSizeId);
    this.#map = resolveMap(mapId);
    this.#world = createWorld(mapSize);
    // Mesmas estruturas do anfitrião: a previsão do movimento já respeita as paredes.
    this.#obstacles = createObstacles(this.#map.id, this.#world);
    this.#vehicle = new Vehicle(vehicleSpot(this.#world, this.#obstacles));
    showMapInfo(this.#map, mapSize);
    this.#network = network;
    this.#self = createSlot(guestCharacterId, this.#spriteAssets);
    this.#ally = createSlot(hostCharacterId, this.#spriteAssets);
    this.#ally.player.x = this.#world.width / 2;
    this.#ally.player.y = this.#world.height / 2;
    this.#self.player.x = this.#world.width / 2 + 70;
    this.#self.player.y = this.#world.height / 2;
    this.#enemies = this.#enemyAssets ? new EnemyManager(this.#enemyAssets, null, mapSize.multiplier) : null;
    // Só para o minimapa desenhar as estruturas (o convidado não simula inimigos).
    this.#enemies?.setObstacles(this.#obstacles);
    this.#renderer.resize();
    this.#camera.snapTo(this.#self.player, this.#renderer.width, this.#renderer.height, this.#world);
    this.#input.attach(this.#canvas);
    this.#running = true;
    this.#loop.start();
  }

  get isPaused() { return this.#menuPaused; }

  // Placar do Tab: você primeiro, depois o anfitrião.
  get scoreboard() {
    if (!this.#self || !this.#ally) return null;
    const entry = (slot, score, self) => ({
      self, characterId: slot.characterId, alive: slot.player.health > 0, health: slot.player.health, maxHealth: slot.player.maxHealth,
      kills: score?.[0] ?? 0, deaths: score?.[1] ?? 0, damage: score?.[2] ?? 0,
      augments: slot.augments.summary, buffs: slot.augments.buffs, rerolls: slot.augments.rerolls,
    });
    const enemies = this.#enemies;
    return {
      mapName: this.#map?.name ?? "", wave: enemies?.wave ?? 1, elapsed: enemies?.elapsed ?? 0, level: enemies?.level ?? 1, kills: enemies?.kills ?? 0,
      players: [entry(this.#self, this.#score[1], true), entry(this.#ally, this.#score[0], false)],
    };
  }
  get pauseSummary() {
    const enemies = this.#enemies;
    return { wave: enemies?.wave ?? 1, kills: enemies?.kills ?? 0, elapsed: enemies?.elapsed ?? 0, level: enemies?.level ?? 1 };
  }

  receiveSnapshot(message) {
    if (!Number.isFinite(message.n) || message.n <= this.#lastSequence) return;
    this.#lastSequence = message.n;
    this.#pendingSnapshot = message;
  }

  stop() {
    if (!this.#running) return;
    augmentPicker.close();
    augmentPicker.setWaiting(false);
    this.#running = false;
    this.#loop.stop();
    this.#input.detach();
  }

  endSession() {
    this.stop();
    this.#network = null;
    this.#self = null;
    this.#ally = null;
    this.#allyTarget = null;
    this.#enemies = null;
    this.#obstacles = null;
    this.#vehicle = null;
    this.#epoch = 0;
    this.#synced = false;
    this.#pendingSnapshot = null;
    this.#lastSequence = 0;
    this.#offer = null;
    this.#paused = false;
    this.#menuPaused = false;
    pauseMenu.close();
    this.#camera = new Camera();
  }

  update(deltaTime) {
    if (!this.#running) return;
    if (this.#pendingSnapshot) {
      this.#applySnapshot(this.#pendingSnapshot);
      this.#pendingSnapshot = null;
    }
    const me = this.#self.player;
    const ally = this.#ally.player;
    const alive = me.health > 0;
    this.#updateAugmentChoice();
    if (this.#paused) {
      this.#sendInput();
      return;
    }
    const vehicle = this.#vehicle;
    if (vehicle) vehicle.advanceNet(deltaTime);
    if (vehicle?.consumeHurt() && me.inVehicle) this.#camera.shake(2.5, 0.12);
    if (me.inVehicle && vehicle) {
      // Dirigindo: o tanque é simulado no anfitrião; a câmera segue a cópia dele.
      me.x = vehicle.x; me.y = vehicle.y;
    } else if (this.#synced && alive) {
      me.update(this.#input, deltaTime, this.#world);
      this.#obstacles?.resolveCircle(me, me.radius);
      // Tanque parado é sólido (o anfitrião faz o mesmo; assim não há correção).
      if (vehicle && !vehicle.destroyed) {
        const dx = me.x - vehicle.x; const dy = me.y - vehicle.y;
        const minimum = vehicle.radius + me.radius; const distance = Math.hypot(dx, dy);
        if (distance < minimum) {
          me.x = vehicle.x + (distance > 0.01 ? dx / distance : 1) * minimum;
          me.y = vehicle.y + (distance > 0.01 ? dy / distance : 0) * minimum;
          this.#obstacles?.resolveCircle(me, me.radius);
        }
      }
      // Mira pelo cursor aplicada na hora, sem esperar a volta do anfitrião:
      // arma e corpo do convidado acompanham o mouse sem atraso de rede.
      if (settings.get("weaponAim") === "mouse") {
        const mouse = this.#input.mousePosition; const aim = this.#input.aimDirection;
        const point = mouse ? { x: mouse.x + this.#camera.x, y: mouse.y + this.#camera.y }
          : aim ? { x: me.x + aim.x * 240, y: me.y + aim.y * 240 } : null;
        if (point && Math.hypot(point.x - me.x, point.y - me.y) > 4) me.setFacingAngle(Math.atan2(point.y - me.y, point.x - me.x), deltaTime, true);
      }
    }
    else me.animateRemote(deltaTime);

    if (this.#allyTarget) {
      ally.x = smoothTowards(ally.x, this.#allyTarget.x, deltaTime);
      ally.y = smoothTowards(ally.y, this.#allyTarget.y, deltaTime);
    }
    ally.animateRemote(deltaTime);
    this.#enemies?.advanceNet(deltaTime);
    for (const slot of [this.#self, this.#ally]) {
      slot.weapons.advanceNet(deltaTime);
      slot.abilities.advanceNet(deltaTime);
      slot.augments.advanceNet(deltaTime);
    }

    this.#sendInput();
    const cameraTarget = !alive && ally.health > 0 ? ally : me;
    this.#camera.follow(cameraTarget, this.#renderer.width, this.#renderer.height, this.#world, deltaTime);
  }

  render() {
    if (!this.#self) return;
    const enemies = this.#enemies;
    this.#renderer.render({
      world: this.#world,
      map: this.#map,
      player: this.#self.player,
      enemies,
      weapons: this.#self.weapons,
      abilities: this.#self.abilities,
      camera: this.#camera,
      elapsedTime: enemies?.elapsed ?? 0,
      enemyCount: enemies?.count ?? 0,
      kills: enemies?.kills ?? 0,
      wave: enemies?.wave ?? 1,
      waveInfo: enemies?.waveInfo ?? null,
      waveAnnouncementRemaining: enemies?.announcementRemaining ?? 0,
      experience: enemies?.experienceState ?? null,
      allies: [{ player: this.#ally.player, weapons: this.#ally.weapons, abilities: this.#ally.abilities, augments: this.#ally.augments, label: "ALIADO" }],
      squad: true,
      augments: this.#self.augments,
      vehicle: this.#vehicle,
      canDrive: this.#self.augments.canDriveTank,
    });
  }

  #applySnapshot(snapshot) {
    const me = this.#self.player;
    const ally = this.#ally.player;
    const own = snapshot.guest;
    const host = snapshot.host;
    if (Array.isArray(snapshot.sc)) this.#score = snapshot.sc;
    if (own?.pl) {
      // Época diferente = o anfitrião moveu este operador (habilidade, reviver, início).
      const forced = own.ep !== this.#epoch;
      const drifted = Math.hypot(own.pl.x - me.x, own.pl.y - me.y) > SELF_CORRECTION_DISTANCE;
      if (forced) this.#epoch = own.ep;
      const healthBefore = me.health;
      me.applyNetState(own.pl, { position: forced || drifted || !this.#synced, motion: false });
      if (this.#synced && me.health < healthBefore - 0.01) this.#camera.shake(4.5, 0.22);
      this.#self.weapons.applyNetState(own.w);
      this.#self.abilities.applyNetState(own.a);
      this.#self.augments.applyNetState(own.au);
      this.#offer = own.of ?? null;
      this.#synced = true;
    }
    if (host?.pl) {
      const target = { x: host.pl.x, y: host.pl.y };
      const snap = !this.#allyTarget || Math.hypot(target.x - ally.x, target.y - ally.y) > ALLY_SNAP_DISTANCE;
      ally.applyNetState(host.pl, { position: snap, motion: true });
      this.#allyTarget = target;
      this.#ally.weapons.applyNetState(host.w);
      this.#ally.abilities.applyNetState(host.a);
      this.#ally.augments.applyNetState(host.au);
    }
    this.#paused = snapshot.pz === true;
    const menuPaused = snapshot.pp === 1;
    if (menuPaused !== this.#menuPaused) {
      this.#menuPaused = menuPaused;
      this.#network?.onPauseChange?.(menuPaused);
    }
    this.#enemies?.applyNetState(snapshot.en);
    const vehicle = this.#vehicle;
    if (vehicle && snapshot.vh) {
      vehicle.applyNetState(snapshot.vh);
      for (const [player, who] of [[me, "guest"], [ally, "host"]]) {
        const driving = vehicle.driver === who;
        if (driving && !player.inVehicle) player.enterVehicle(vehicle);
        else if (!driving && player.inVehicle) player.exitVehicle();
      }
    }
  }

  // Mostra as cartas que o anfitrião sorteou para este operador; a escolha
  // vai pelo canal de controle e o anfitrião aplica.
  #updateAugmentChoice() {
    const offer = this.#offer;
    const loadout = this.#self.augments;
    if (offer && Array.isArray(offer.o)) {
      loadout.offer = offer.o;
      loadout.offerLevel = offer.l ?? 1;
      loadout.offerBonus = offer.b === 1 ? "core" : offer.b === 2 ? "boss" : false;
      loadout.rerolls = offer.r ?? 0;
      augmentPicker.open({ level: loadout.offerLevel, cards: loadout.offerCards(), rerolls: loadout.rerolls, owned: loadout.summary, synergies: loadout.synergies, bonus: loadout.offerBonus }, {
        onPick: (index) => this.#network?.send({ t: "aug", i: index }),
        onReroll: () => this.#network?.send({ t: "aug", r: 1 }),
      });
    } else {
      loadout.offer = null;
      augmentPicker.close();
    }
    augmentPicker.setWaiting(this.#paused && !offer);
  }

  #sendInput() {
    if (!this.#network) return;
    const down = [];
    const up = [];
    for (const code of ABILITY_KEYS) {
      if (this.#input.consumePressed(code)) down.push(code);
      if (this.#input.consumeReleased(code)) up.push(code);
    }
    // Aviso local de "indisponível" (o buffer de verdade roda no anfitrião).
    if (down.length && this.#self) {
      const slots = normalizeSlots(this.#self.abilities.hudState, this.#self.player.operatorId);
      for (const code of down) {
        const slot = slots.find((item) => "Key" + item.key === code);
        if (!slot || slot.ready || (slot.key === "V" && slot.charging)) continue;
        if (slot.key !== "V" && slot.cooldown > 0 && slot.cooldown <= 0.35) continue;
        this.#renderer.abilityHud.deny(slot.key);
      }
    }
    const keys = [...MOVEMENT_KEYS, ...ABILITY_KEYS].filter((code) => this.#input.isPressed(code));
    const mouse = this.#input.mousePosition;
    const me = this.#self.player;
    const message = { t: "in", keys, down, up };
    message.am = settings.get("weaponAim") === "mouse" ? 0 : 1;
    if (mouse) {
      message.mx = Math.round(mouse.x + this.#camera.x);
      message.my = Math.round(mouse.y + this.#camera.y);
    } else if (this.#input.aimDirection) {
      const aim = this.#input.aimDirection;
      message.mx = Math.round(me.x + aim.x * 240);
      message.my = Math.round(me.y + aim.y * 240);
    }
    if (this.#synced) {
      message.x = Math.round(me.x * 10) / 10;
      message.y = Math.round(me.y * 10) / 10;
      message.epoch = this.#epoch;
      message.mv = me.moving;
    }
    this.#network.send(message);
  }
}
