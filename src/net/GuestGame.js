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
import { AugmentLoadout, AUGMENT_PICK_TIME } from "../core/Augments.js";
import { pauseMenu } from "../ui/PauseMenu.js";
import { augmentPicker } from "../ui/AugmentPicker.js";
import { Vehicle, vehicleSpot } from "../core/Vehicle.js";
import { Progress } from "../core/Progress.js";
import { ownerOf, playerColor, playerLabel } from "../data/squad.js";

const MOVEMENT_KEYS = Object.freeze(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"]);
const ABILITY_KEYS = Object.freeze(["KeyQ", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyF"]);
const ALLY_SNAP_DISTANCE = 160;
const SELF_CORRECTION_DISTANCE = 220;

function createSlot(index, characterId, spriteAssets) {
  const operator = OPERATORS.find((entry) => entry.id === characterId) ?? OPERATORS[0];
  return {
    index,
    owner: ownerOf(index),
    characterId: operator.id,
    player: new Player(0, 0, spriteAssets, operator),
    weapons: new WeaponSystem({ operatorId: operator.id }),
    abilities: operator.id === "operator-01" ? new AbilitySystem() : new SpecialistAbilitySystem(operator.id),
    augments: new AugmentLoadout("remote", operator.id),
    progress: new Progress(),
    target: null,
  };
}

// Partida do convidado: não simula inimigos nem combate. Prevê apenas o próprio
// movimento (para o controle responder na hora) e desenha o estado vindo do anfitrião.
// O esquadrão tem até 5 operadores: você e os outros (o anfitrião é a vaga 0).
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
  #you = 1;
  #self = null;
  // Os outros operadores, pela ordem das vagas.
  #others = [];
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
  // Aprimoramentos: oferta vinda do anfitrião (com o tempo que falta) e pausa geral.
  #offer = null;
  #paused = false;
  // Pausa pelo menu (de qualquer jogador); o anfitrião avisa no snapshot.
  #menuPaused = false;
  // Placar vindo do anfitrião: vaga → [abates, mortes, dano].
  #score = new Map();
  // Último pedido de tremor de tela visto nas suas habilidades.
  #shakeSeen = { system: null, seq: 0 };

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

  // you: a vaga deste convidado; players: [{ index, characterId }] de todo o esquadrão.
  start({ mapId, mapSizeId, you, players = [], network }) {
    this.endSession();
    const mapSize = resolveMapSize(mapSizeId);
    this.#map = resolveMap(mapId);
    this.#world = createWorld(mapSize);
    // Mesmas estruturas do anfitrião: a previsão do movimento já respeita as paredes.
    this.#obstacles = createObstacles(this.#map.id, this.#world);
    this.#vehicle = new Vehicle(vehicleSpot(this.#world, this.#obstacles));
    showMapInfo(this.#map, mapSize);
    this.#network = network;
    this.#you = you;
    const roster = players.length ? players : [{ index: 0, characterId: OPERATORS[0].id }, { index: you, characterId: OPERATORS[0].id }];
    for (const entry of roster) {
      const slot = createSlot(entry.index, entry.characterId, this.#spriteAssets);
      slot.player.x = this.#world.width / 2 + entry.index * 60;
      slot.player.y = this.#world.height / 2;
      if (entry.index === you) this.#self = slot;
      else this.#others.push(slot);
    }
    this.#self ??= createSlot(you, OPERATORS[0].id, this.#spriteAssets);
    this.#others.sort((a, b) => a.index - b.index);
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

  // Placar do Tab: você primeiro, depois os outros pela ordem das vagas.
  get scoreboard() {
    if (!this.#self) return null;
    const entry = (slot, self) => {
      const score = this.#score.get(slot.index);
      const player = slot.player;
      return {
        self, index: slot.index, label: playerLabel(slot.index), color: playerColor(slot.index),
        characterId: slot.characterId, level: slot.progress.level,
        alive: player.health > 0, health: player.health, maxHealth: player.maxHealth, choosing: player.choosing,
        kills: score?.[0] ?? 0, deaths: score?.[1] ?? 0, damage: score?.[2] ?? 0,
        augments: slot.augments.summary, buffs: slot.augments.buffs, rerolls: slot.augments.rerolls,
      };
    };
    const enemies = this.#enemies;
    return {
      mapName: this.#map?.name ?? "", wave: enemies?.wave ?? 1, elapsed: enemies?.elapsed ?? 0, level: this.#self.progress.level, kills: enemies?.kills ?? 0,
      players: [entry(this.#self, true), ...this.#others.map((slot) => entry(slot, false))],
    };
  }

  get pauseSummary() {
    const enemies = this.#enemies;
    return { wave: enemies?.wave ?? 1, kills: enemies?.kills ?? 0, elapsed: enemies?.elapsed ?? 0, level: this.#self?.progress.level ?? 1, players: 1 + this.#others.length };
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
    this.#others = [];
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
    this.#score = new Map();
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
    const alive = me.health > 0;
    this.#updateAugmentChoice(deltaTime);
    if (this.#paused) {
      this.#sendInput();
      return;
    }
    // Habilidade forte sua (simulada no anfitrião): tremor de tela aqui.
    const request = this.#self.abilities.shake;
    if (request) {
      if (this.#shakeSeen.system !== this.#self.abilities) this.#shakeSeen = { system: this.#self.abilities, seq: request.seq };
      else if (request.seq > this.#shakeSeen.seq) { this.#shakeSeen.seq = request.seq; this.#camera.shake(request.strength, request.duration); }
    }
    const vehicle = this.#vehicle;
    if (vehicle) vehicle.advanceNet(deltaTime);
    if (vehicle?.consumeHurt() && me.inVehicle) this.#camera.shake(2.5, 0.12);
    // Escolhendo aprimoramento: fica parado (o anfitrião protege e segura a posição).
    const choosing = Boolean(this.#offer);
    if (me.inVehicle && vehicle) {
      // Dirigindo: o tanque é simulado no anfitrião; a câmera segue a cópia dele.
      me.x = vehicle.x; me.y = vehicle.y;
    } else if (this.#synced && alive && !choosing) {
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

    for (const slot of this.#others) {
      const player = slot.player;
      if (slot.target) {
        player.x = smoothTowards(player.x, slot.target.x, deltaTime);
        player.y = smoothTowards(player.y, slot.target.y, deltaTime);
      }
      player.animateRemote(deltaTime);
    }
    this.#enemies?.advanceNet(deltaTime);
    for (const slot of [this.#self, ...this.#others]) {
      slot.weapons.advanceNet(deltaTime);
      slot.abilities.advanceNet(deltaTime);
      slot.augments.advanceNet(deltaTime);
      slot.progress.update(deltaTime);
    }

    this.#sendInput();
    // Caído: a câmera acompanha o primeiro aliado de pé.
    const cameraTarget = !alive ? this.#others.find((slot) => slot.player.health > 0)?.player ?? me : me;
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
      // Barra de experiência com o seu nível (cada operador tem o próprio).
      experience: enemies?.experienceStateFor(this.#self.progress) ?? null,
      allies: this.#others.map((slot) => ({
        player: slot.player, weapons: slot.weapons, abilities: slot.abilities, augments: slot.augments,
        label: playerLabel(slot.index), color: playerColor(slot.index), level: slot.progress.level,
      })),
      squad: true,
      augments: this.#self.augments,
      vehicle: this.#vehicle,
      canDrive: this.#self.augments.canDriveTank,
    });
  }

  #applySnapshot(snapshot) {
    const me = this.#self.player;
    if (Array.isArray(snapshot.sc)) {
      this.#score = new Map(snapshot.sc.filter(Array.isArray).map(([index, kills, deaths, damage]) => [index, [kills, deaths, damage]]));
    }
    const states = Array.isArray(snapshot.ps) ? snapshot.ps : [];
    // Quem saiu da partida some da lista.
    const present = new Set(states.map((state) => state.i));
    if (states.length) this.#others = this.#others.filter((slot) => present.has(slot.index));
    for (const state of states) {
      if (state.i === this.#you) this.#applyOwnState(state, snapshot);
      else this.#applyOtherState(state);
    }
    this.#offer = snapshot.of ?? null;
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
      for (const slot of [this.#self, ...this.#others]) {
        const player = slot.player;
        const driving = vehicle.driver === slot.owner;
        if (driving && !player.inVehicle) player.enterVehicle(vehicle);
        else if (!driving && player.inVehicle) player.exitVehicle();
      }
    }
    if (me.inVehicle && vehicle) { me.x = vehicle.x; me.y = vehicle.y; }
  }

  #applyOwnState(state, snapshot) {
    const slot = this.#self;
    const me = slot.player;
    if (!state.pl) return;
    // Época diferente = o anfitrião moveu este operador (habilidade, reviver, início).
    const forced = snapshot.ep !== this.#epoch;
    const drifted = Math.hypot(state.pl.x - me.x, state.pl.y - me.y) > SELF_CORRECTION_DISTANCE;
    if (forced) this.#epoch = snapshot.ep;
    const healthBefore = me.health;
    me.applyNetState(state.pl, { position: forced || drifted || !this.#synced, motion: false });
    if (this.#synced && me.health < healthBefore - 0.01) this.#camera.shake(4.5, 0.22);
    slot.weapons.applyNetState(state.w);
    slot.abilities.applyNetState(state.a);
    slot.augments.applyNetState(state.au);
    slot.progress.applyNetState(state.xp);
    this.#synced = true;
  }

  #applyOtherState(state) {
    let slot = this.#others.find((item) => item.index === state.i);
    if (!slot) {
      // Vaga que não estava na lista do início (não deveria acontecer): cria na hora.
      slot = createSlot(state.i, state.pl?.op ?? OPERATORS[0].id, this.#spriteAssets);
      this.#others.push(slot);
      this.#others.sort((a, b) => a.index - b.index);
    }
    if (!state.pl) return;
    const player = slot.player;
    const target = { x: state.pl.x, y: state.pl.y };
    const snap = !slot.target || Math.hypot(target.x - player.x, target.y - player.y) > ALLY_SNAP_DISTANCE;
    player.applyNetState(state.pl, { position: snap, motion: true });
    slot.target = target;
    slot.weapons.applyNetState(state.w);
    slot.abilities.applyNetState(state.a);
    slot.augments.applyNetState(state.au);
    slot.progress.applyNetState(state.xp);
  }

  // Mostra as cartas que o anfitrião sorteou para este operador, com o tempo que
  // falta; a escolha vai pelo canal de controle e o anfitrião aplica.
  #updateAugmentChoice(deltaTime) {
    const offer = this.#offer;
    const loadout = this.#self.augments;
    if (offer && Array.isArray(offer.o)) {
      loadout.offer = offer.o;
      loadout.offerLevel = offer.l ?? 1;
      loadout.offerBonus = offer.b === 1 ? "core" : offer.b === 2 ? "boss" : false;
      loadout.rerolls = offer.r ?? 0;
      // O relógio anda aqui entre um estado e outro; o anfitrião é quem decide.
      if (Number.isFinite(offer.t)) {
        offer.t = Math.max(0, offer.t - (this.#menuPaused ? 0 : deltaTime));
        loadout.offerTime = offer.t;
      }
      augmentPicker.open({ level: loadout.offerLevel, cards: loadout.offerCards(), rerolls: loadout.rerolls, owned: loadout.summary, synergies: loadout.synergies, bonus: loadout.offerBonus }, {
        // Junto vai quais cartas estavam na tela: se o tempo acabou no anfitrião e
        // já chegaram outras, a escolha antiga é ignorada (não vale para as novas).
        onPick: (index) => this.#network?.send({ t: "aug", i: index, k: offer.o.join(",") }),
        onReroll: () => this.#network?.send({ t: "aug", r: 1, k: offer.o.join(",") }),
      });
      augmentPicker.setTimer(loadout.offerTime, AUGMENT_PICK_TIME);
    } else {
      loadout.offer = null;
      augmentPicker.close();
    }
    augmentPicker.setWaiting(false);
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
    if (down.length && this.#self && !this.#self.player.inVehicle && !this.#offer) {
      const slots = normalizeSlots(this.#self.abilities.hudState, this.#self.player.operatorId);
      for (const code of down) {
        const slot = slots.find((item) => "Key" + item.key === code);
        if (!slot || slot.ready || (slot.key === "V" && slot.charging)) continue;
        if (slot.key !== "V" && slot.cooldown > 0 && slot.cooldown <= 0.35) continue;
        this.#renderer.abilityHud.deny(slot.key);
      }
    }
    // Escolhendo aprimoramento: não manda movimento (o anfitrião seguraria a posição).
    const choosing = Boolean(this.#offer);
    const keys = [...(choosing ? [] : MOVEMENT_KEYS), ...ABILITY_KEYS].filter((code) => this.#input.isPressed(code));
    const mouse = this.#input.mousePosition;
    const me = this.#self.player;
    const message = { t: "in", keys, down: choosing ? [] : down, up };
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
      message.mv = choosing ? false : me.moving;
    }
    this.#network.send(message);
  }
}
