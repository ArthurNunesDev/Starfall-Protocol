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
import { AugmentLoadout, AUGMENT_PICK_TIME, LEVEL_HEALTH } from "./Augments.js";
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
import { Vehicle, vehicleSpot, WELD_DISTANCE } from "./Vehicle.js";
import { Progress } from "./Progress.js";
import { ownerOf, playerColor, playerLabel } from "../data/squad.js";

// No toque, a mira fica à frente do operador, na direção do joystick.
const TOUCH_AIM_DISTANCE = 240;

const PLAYER_RADIUS = 15;
const SAVE_INTERVAL = 1;
// Estado para os convidados: 30 por segundo com um convidado; com mais gente,
// 20 por segundo (cada convidado recebe o seu, com os inimigos perto dele).
const SNAPSHOT_INTERVAL = 1 / 30;
const SNAPSHOT_INTERVAL_CROWD = 1 / 20;
const ALLY_SPAWN_OFFSET = 90;

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

// Entrada vazia: enquanto dirige, as habilidades do operador seguem recarregando
// (e os efeitos em andamento continuam), mas as teclas vão para o tanque.
const NO_INPUT = Object.freeze({
  isPressed: () => false, consumePressed: () => false, consumeReleased: () => false,
  peekPressed: () => false, pushPressed() {}, mousePosition: null, aimDirection: null, mouseWorldPosition: null,
});
const ACTION_KEYS = Object.freeze(["KeyQ", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyF"]);
// Descarta apertos feitos enquanto o operador escolhia um aprimoramento.
function drainActionKeys(input) {
  for (const code of ACTION_KEYS) { input.consumePressed(code); input.consumeReleased(code); }
}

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
  // Variação escolhida em cada tecla (Q Z X C V) para o operador do anfitrião.
  #loadout = null;
  #onGameOver;
  #profile;
  #weapons;
  #abilities;
  // Multijogador (anfitrião): até 4 convidados, um registro por vaga, e o canal para eles.
  #network = null;
  #remotes = [];
  // O anfitrião visto como membro do esquadrão (mesma forma das vagas remotas).
  #host;
  #snapshotTimer = 0;
  #snapshotSequence = 0;
  #lastWave = 1;
  // Aprimoramentos do operador local (cada nível dele dá uma escolha).
  #augments = new AugmentLoadout("host");
  #pendingAugments = null;
  #pendingScore = null;
  #paused = false;
  // Pausa pelo menu (Esc/P). No co-op vale para todos.
  #userPaused = false;
  // Placar (Tab): abates, mortes e dano de cada operador (por dono: "host", "g1"…).
  #score = {};
  #alive = {};
  // Estruturas sólidas do mapa atual (null nos mapas sem colisão).
  #obstacles = null;
  // M3A3 Bradley estacionado no mapa (dirige quem tem "Motorista de Tanque").
  #vehicle = null;
  // Último pedido de tremor de tela visto das habilidades do operador local.
  #shakeSeen = { system: null, seq: 0 };

  constructor(canvas, profile = null, onGameOver = null) {
    this.#canvas = canvas;
    this.#renderer = new Renderer(canvas);
    this.#profile = profile;
    this.#onGameOver = typeof onGameOver === "function" ? onGameOver : () => {};
    const game = this;
    this.#host = {
      index: 0, owner: "host", remote: false,
      get player() { return game.#player; },
      get augments() { return game.#augments; },
      get abilities() { return game.#abilities; },
      get weapons() { return game.#weapons; },
      get characterId() { return game.#characterId; },
      get progress() { return game.#enemies?.progress ?? null; },
    };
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
      const member = this.#memberByOwner(owner);
      this.#scoreFor(member.owner).damage += amount;
      member.augments.onDamageDealt(amount);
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
    this.#loadout = savedSession.loadout ?? null;
    this.#configureCharacter(this.#characterId);
    this.#pendingCamera = savedSession.camera;
    return true;
  }

  start(characterId = this.#characterId, mapId = this.#map.id, mapSizeId = this.#mapSize.id, loadout = undefined) {
    if (this.#running) return;
    if (typeof characterId === "string" && characterId.trim()) this.#characterId = characterId;
    if (loadout !== undefined) this.#loadout = loadout;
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
    this.#score = {};
    this.#alive = {};
    const saved = this.#pendingScore;
    if (saved) for (const key of ["kills", "deaths", "damage"]) if (Number.isFinite(saved[key])) this.#scoreFor("host")[key] = saved[key];
    this.#pendingScore = null;
    this.#paused = false;
    this.#userPaused = false;
    pauseMenu.close();
    for (const remote of this.#remotes) this.#placeRemote(remote);
    if (this.#enemyAssets) {
      this.#enemies = new EnemyManager(this.#enemyAssets, this.#handleEnemyDefeated, this.#mapSize.multiplier);
      this.#enemies.setObstacles(this.#obstacles);
      this.#enemies.setBlockers([this.#vehicle]);
      if (this.#pendingExperience) this.#enemies.restoreExperience(this.#pendingExperience);
    }
    this.#pendingExperience = null;
    // Vida já com o bônus do nível (partida retomada) e cheia no começo.
    for (const member of this.#members) {
      member.augments.apply(member.player, member.abilities, member.progress?.level ?? 1);
      member.player.heal(member.player.maxHealth);
    }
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

  // Inicia uma partida como anfitrião. guests: [{ index (1 a 4), characterId }].
  // network: { sendState(index, snapshot), onGameOver(summary) }.
  startHost({ characterId, mapId, mapSizeId, loadout = null, guests = [], network }) {
    this.endSession();
    this.#network = network;
    this.#remotes = guests.map((guest) => this.#createRemoteSlot(guest.index, guest.characterId, guest.loadout));
    this.start(characterId, mapId, mapSizeId, loadout);
  }

  #remoteAt(index) { return this.#remotes.find((remote) => remote.index === index) ?? null; }

  receiveRemoteInput(index, message) {
    this.#remoteAt(index)?.input.apply(message);
  }

  // Escolha de um convidado na tela de aprimoramentos ({ i: carta } ou { r: 1 } para rerrolar).
  receiveAugmentChoice(index, message) {
    const remote = this.#remoteAt(index);
    if (!remote?.augments.offer) return;
    // Escolha feita sobre cartas que já não estão mais na oferta (o tempo acabou antes).
    if (typeof message.k === "string" && message.k !== remote.augments.offer.join(",")) return;
    if (message.r) remote.augments.reroll();
    else if (Number.isInteger(message.i)) remote.augments.choose(message.i, remote.player);
  }

  // Um convidado saiu: a partida continua com quem ficou.
  dropRemote(index) {
    const remote = this.#remoteAt(index);
    if (!remote) return;
    if (this.#vehicle?.driver === remote.owner) this.#vehicle.driver = null;
    remote.player.exitVehicle();
    this.#remotes = this.#remotes.filter((item) => item !== remote);
    if (!this.#remotes.length) this.#network = null;
  }

  // Operadores da partida, pela ordem das vagas: o anfitrião e cada convidado.
  get #members() { return [this.#host, ...this.#remotes]; }

  // Quem é o dono de um dano ou abate (sem dono conhecido, conta para o anfitrião).
  #memberByOwner(owner) {
    if (!owner || owner === "host") return this.#host;
    return this.#remotes.find((remote) => remote.owner === owner) ?? this.#host;
  }

  #scoreFor(owner) {
    this.#score[owner] ??= { kills: 0, deaths: 0, damage: 0 };
    return this.#score[owner];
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
    return { wave: this.#enemies?.wave ?? 1, kills: this.#enemies?.kills ?? 0, elapsed: this.#elapsedTime, level: this.#enemies?.level ?? 1, players: 1 + this.#remotes.length };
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
    this.#remotes = [];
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
    const squad = this.#remotes.length > 0;
    // Pausa pelo menu: nada avança (no co-op os convidados continuam recebendo o estado).
    if (this.#userPaused) {
      if (squad) this.#sendSnapshot(deltaTime);
      return;
    }
    // Solo: a partida para enquanto você escolhe um aprimoramento. No co-op ela
    // segue; quem está escolhendo fica parado e protegido até escolher.
    if (this.#updateAugmentChoice(deltaTime)) return;
    const members = this.#members;
    // Cada operador tem o próprio nível (vida máxima e raridade das cartas).
    for (const member of members) {
      member.augments.apply(member.player, member.abilities, member.progress?.level ?? 1);
      // Habilidades de suporte (Égide) alcançam o esquadrão inteiro.
      member.abilities.squad = members;
    }
    // Levantado pela Égide de um convidado: a posição já foi ajustada aqui.
    this.#player.forcedMove = false;
    const localAlive = this.#player.health > 0;
    const hostDriving = this.#player.inVehicle;
    const hostChoosing = this.#player.choosing;
    if (localAlive && !hostDriving && !hostChoosing) {
      this.#player.update(this.#input, deltaTime, this.#world);
      this.#obstacles?.resolveCircle(this.#player, this.#player.radius);
    }
    if (hostChoosing) drainActionKeys(this.#input);
    this.#elapsedTime += deltaTime;
    const mouse = this.#input.mousePosition;
    const aim = this.#input.aimDirection;
    const mouseWorldPosition = mouse
      ? { x: mouse.x + this.#camera.x, y: mouse.y + this.#camera.y }
      : aim ? { x: this.#player.x + aim.x * TOUCH_AIM_DISTANCE, y: this.#player.y + aim.y * TOUCH_AIM_DISTANCE } : null;
    // A mira (arma) é definida uma única vez por quadro, pelo WeaponSystem:
    // alvo travado ou, sem alvo, o cursor. Antes o cursor e o alvo disputavam
    // a direção a cada quadro e o operador "tremia" entre os dois.
    if (localAlive && (hostDriving || hostChoosing)) {
      // Dirigindo (Q Z X C V são do tanque) ou escolhendo: as habilidades só recarregam.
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
    this.#watchShake(this.#abilities);
    for (const remote of this.#remotes) this.#updateRemote(remote, deltaTime);
    this.#updateVehicle(deltaTime, mouseWorldPosition);
    const players = squad ? members.map((member) => member.player) : this.#player;
    const worldEffects = squad
      ? members.flatMap((member) => member.abilities.worldEffects ?? [])
      : this.#abilities.worldEffects ?? [];
    this.#enemies?.update(players, deltaTime, this.#world, this.#elapsedTime, worldEffects);
    // Empurrões de inimigos não tiram o motorista de dentro do tanque.
    this.#syncDrivers();
    // Poções: o efeito vai para quem bebeu.
    for (const pickup of this.#enemies?.takePotionPickups() ?? []) {
      members.find((member) => member.player === pickup.player)?.augments.addBuff(pickup.id);
    }
    this.#trackDeaths();
    // Cada nível de um operador vale uma escolha de aprimoramento para ele.
    for (const member of members) {
      const levelUps = member.progress?.takeLevelUps() ?? 0;
      if (levelUps <= 0) continue;
      member.augments.addLevels(levelUps, member.progress.level);
      // Cada nível: +10 de vida máxima, que já chega cheia.
      member.augments.apply(member.player, member.abilities, member.progress.level);
      member.player.heal(LEVEL_HEALTH * levelUps);
    }
    const hostArmed = localAlive && !hostDriving && !this.#player.choosing;
    // Aliados para o Drone de Reparo (aprimoramento); a arma segue a escolhida depois dos chefes.
    const allies = members.map((member) => member.player);
    this.#weapons.setWeapon(this.#augments.weaponId);
    this.#weapons.update(this.#player, this.#enemies, deltaTime, mouseWorldPosition,
      hostArmed ? { ...this.#augments.weaponModifiers(this.#abilities.weaponModifiers, this.#player), aimMode: settings.get("weaponAim") } : { paused: true });
    this.#augments.update(deltaTime, this.#player, this.#enemies, allies);
    for (const remote of this.#remotes) {
      const player = remote.player;
      const armed = player.health > 0 && !player.inVehicle && !player.choosing;
      remote.weapons.setWeapon(remote.augments.weaponId);
      remote.weapons.update(player, this.#enemies, deltaTime, remote.input.mouseWorldPosition,
        armed ? { ...remote.augments.weaponModifiers(remote.abilities.weaponModifiers, player), aimMode: remote.input.aimMode } : { paused: true });
      remote.augments.update(deltaTime, player, this.#enemies, allies);
      // Se uma habilidade moveu o aliado (teleporte, investida), o convidado precisa
      // adotar a posição do anfitrião: a "época" avisa que a posição dele ficou velha.
      if (Math.hypot(player.x - remote.anchorX, player.y - remote.anchorY) > 0.5) remote.epoch += 1;
    }
    // Caído no co-op: a câmera acompanha o primeiro aliado de pé.
    const cameraTarget = !localAlive ? this.#remotes.find((remote) => remote.player.health > 0)?.player ?? this.#player : this.#player;
    if (this.#player.consumeHurt()) this.#camera.shake(4.5, 0.22);
    if (this.#vehicle?.consumeHurt() && this.#player.inVehicle) this.#camera.shake(2.5, 0.12);
    this.#camera.follow(cameraTarget, this.#renderer.width, this.#renderer.height, this.#world, deltaTime);
    this.#saveAccumulator += deltaTime;

    if (members.every((member) => member.player.health <= 0)) {
      this.#running = false;
      this.#loop.stop();
      this.#input.detach();
      this.#session.clear();
      augmentPicker.close();
      this.#network?.onGameOver?.({ wave: this.#enemies?.wave ?? 1, kills: this.#enemies?.kills ?? 0, elapsed: this.#elapsedTime, players: members.length });
      this.#onGameOver();
      return;
    }

    if (squad) {
      this.#reviveFallenOnNewWave();
      this.#sendSnapshot(deltaTime);
    }

    if (this.#saveAccumulator >= SAVE_INTERVAL) {
      this.#saveAccumulator %= SAVE_INTERVAL;
      this.#saveSession();
    }
  }

  // Habilidade forte do operador local: tremor de tela (desligável nas configurações).
  #watchShake(abilities) {
    const request = abilities?.shake;
    if (!request) return;
    if (this.#shakeSeen.system !== abilities) { this.#shakeSeen = { system: abilities, seq: request.seq }; return; }
    if (request.seq <= this.#shakeSeen.seq) return;
    this.#shakeSeen.seq = request.seq;
    this.#camera.shake(request.strength, request.duration);
  }

  #createRemoteSlot(index, characterId, loadout = null) {
    const operator = OPERATORS.find((entry) => entry.id === characterId) ?? OPERATORS[0];
    const owner = ownerOf(index);
    const slot = {
      index,
      owner,
      remote: true,
      characterId: operator.id,
      player: new Player(0, 0, this.#spriteAssets, operator),
      input: new RemoteInput(),
      abilities: operator.id === "operator-01" ? new AbilitySystem({ owner, loadout }) : new SpecialistAbilitySystem(operator.id, { owner, loadout }),
      augments: new AugmentLoadout(owner, operator.id),
      progress: new Progress(),
      weapons: null,
      epoch: 0,
      moving: false,
      anchorX: 0,
      anchorY: 0,
      buffers: {},
    };
    // A experiência que este operador recolhe vai para ele mesmo.
    slot.player.progress = slot.progress;
    slot.weapons = new WeaponSystem({
      operatorId: operator.id,
      owner,
      onEnemyDefeated: (record) => slot.abilities.onEnemyDefeated(record.enemy, this.#enemies),
    });
    return slot;
  }

  // Posição ao redor de um operador (cada vaga num lado diferente).
  #besides(anchor, index) {
    const angle = [0, 0, Math.PI, Math.PI / 2, -Math.PI / 2][index] ?? (index * 1.3);
    const position = {
      x: clamp(anchor.x + Math.cos(angle) * ALLY_SPAWN_OFFSET, PLAYER_RADIUS, this.#world.width - PLAYER_RADIUS),
      y: clamp(anchor.y + Math.sin(angle) * ALLY_SPAWN_OFFSET, PLAYER_RADIUS, this.#world.height - PLAYER_RADIUS),
      radius: PLAYER_RADIUS,
    };
    this.#obstacles?.resolveCircle(position, PLAYER_RADIUS);
    return position;
  }

  #placeRemote(remote) {
    const spot = this.#besides(this.#player, remote.index);
    remote.player.x = spot.x; remote.player.y = spot.y;
    remote.epoch += 1;
    remote.anchorX = spot.x; remote.anchorY = spot.y;
  }

  #updateRemote(remote, deltaTime) {
    const player = remote.player;
    let report = remote.input.takeReport();
    // Movido por habilidade de outro (Protocolo Fênix): o convidado adota a posição daqui.
    if (player.forcedMove) {
      player.forcedMove = false;
      remote.epoch += 1;
      report = null;
    }
    if (player.choosing) drainActionKeys(remote.input);
    else if (remote.input.consumePressed("KeyF")) this.#toggleVehicle(remote);
    const driving = player.inVehicle;
    const busy = driving || player.choosing;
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
      } else if (player.movementLocked || player.choosing) {
        // Ancorado (ou escolhendo aprimoramento): não pode andar; volta para a posição atual.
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
    if (!busy) bufferAbilityPresses(remote.input, normalizeSlots(remote.abilities.hudState, player.operatorId), remote.buffers, deltaTime);
    remote.abilities.update(busy ? NO_INPUT : remote.input, player, this.#enemies, deltaTime, this.#world, mouse);
    this.#obstacles?.resolveCircle(player, player.radius);
  }

  // ---------- Bradley ----------

  #driverOf(vehicle) {
    if (!vehicle?.driver) return null;
    const member = this.#memberByOwner(vehicle.driver);
    return member.owner === vehicle.driver ? member : null;
  }

  // F perto do tanque: entra (com o aprimoramento) ou sai.
  #toggleVehicle(member) {
    const vehicle = this.#vehicle;
    if (!vehicle) return;
    if (vehicle.driver === member.owner) { this.#exitVehicle(member); return; }
    if (!member.augments.canDriveTank || !vehicle.canEnter(member.player)) return;
    vehicle.driver = member.owner;
    vehicle.entries += 1;
    member.player.enterVehicle(vehicle);
    if (member.remote) {
      member.epoch += 1;
      member.anchorX = member.player.x;
      member.anchorY = member.player.y;
    }
  }

  #exitVehicle(member, { ejected = false } = {}) {
    const vehicle = this.#vehicle;
    const player = member.player;
    if (vehicle?.driver === member.owner) vehicle.driver = null;
    player.exitVehicle();
    const spot = this.#exitSpot(vehicle ?? player);
    player.x = spot.x; player.y = spot.y;
    this.#obstacles?.resolveCircle(player, player.radius);
    // Ejetado da explosão: alguns segundos sem levar dano.
    if (ejected) player.protect(2);
    if (member.remote) {
      member.epoch += 1;
      member.anchorX = player.x;
      member.anchorY = player.y;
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
    if (this.#player.choosing) this.#input.consumePressed("KeyF");
    else if (this.#input.consumePressed("KeyF")) this.#toggleVehicle(this.#host);
    let driver = this.#driverOf(vehicle);
    // Motorista caiu ou saiu da partida: o tanque fica livre.
    if (vehicle.driver && (!driver || driver.player.health <= 0)) {
      if (driver) this.#exitVehicle(driver); else vehicle.driver = null;
      driver = null;
    }
    // Escolhendo aprimoramento dentro do tanque: ele fica parado, sem atirar.
    const steering = driver && !driver.player.choosing ? driver : null;
    const result = vehicle.update(deltaTime, {
      input: !steering ? NO_INPUT : steering.remote ? steering.input : this.#input,
      wave: this.#enemies?.wave ?? 1,
      enemyManager: this.#enemies, obstacles: this.#obstacles, world: this.#world,
      mouse: !steering ? null : steering.remote ? steering.input.mouseWorldPosition : mouseWorldPosition,
      aimMode: !steering ? "auto" : steering.remote ? steering.input.aimMode : settings.get("weaponAim"),
      owner: vehicle.driver, damage: driver?.augments.vehicleDamageMultiplier ?? 1,
      canRepair: driver?.augments.canRepairMachines === true,
    });
    if (driver) { driver.player.x = vehicle.x; driver.player.y = vehicle.y; }
    if (result === "destroyed" && driver) {
      this.#exitVehicle(driver, { ejected: true });
      if (driver === this.#host) this.#camera.shake(10, 0.5);
    }
    if (driver?.remote && driver.player.inVehicle) { driver.anchorX = driver.player.x; driver.anchorY = driver.player.y; }
    // O tanque é sólido para quem está a pé.
    if (vehicle.destroyed) return;
    for (const member of this.#members) {
      const player = member.player;
      if (player.inVehicle || player.health <= 0) continue;
      // Reparador de Máquinas encostado no tanque: solda a blindagem.
      if (member.augments.canRepairMachines && !player.choosing
        && Math.hypot(player.x - vehicle.x, player.y - vehicle.y) <= WELD_DISTANCE) vehicle.weld(deltaTime);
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
    const driver = this.#driverOf(vehicle);
    if (!driver) return;
    driver.player.x = vehicle.x; driver.player.y = vehicle.y;
    if (driver.remote) { driver.anchorX = vehicle.x; driver.anchorY = vehicle.y; }
  }

  // No co-op, quem caiu volta ao lado de um aliado de pé no início da wave seguinte.
  #reviveFallenOnNewWave() {
    const wave = this.#enemies?.wave ?? 1;
    if (wave === this.#lastWave) return;
    this.#lastWave = wave;
    const members = this.#members;
    const standing = members.filter((member) => member.player.health > 0);
    if (!standing.length) return;
    members.filter((member) => member.player.health <= 0).forEach((fallen, order) => {
      const partner = standing[order % standing.length].player;
      const player = fallen.player;
      player.restoreVitals(player.maxHealth, 0);
      const spot = this.#besides(partner, fallen.index || 1);
      player.x = spot.x; player.y = spot.y;
      if (fallen.remote) {
        fallen.epoch += 1;
        fallen.anchorX = player.x;
        fallen.anchorY = player.y;
      }
    });
  }

  // Um estado por convidado: a parte comum (operadores, placar, tanque) e a dele
  // (época da posição, cartas oferecidas e os inimigos perto dele).
  #sendSnapshot(deltaTime) {
    this.#snapshotTimer += deltaTime;
    if (this.#snapshotTimer < (this.#remotes.length > 1 ? SNAPSHOT_INTERVAL_CROWD : SNAPSHOT_INTERVAL)) return;
    this.#snapshotTimer = 0;
    const members = this.#members;
    const shared = {
      t: "s",
      n: ++this.#snapshotSequence,
      ps: members.map((member) => ({
        i: member.index, pl: member.player.netState, w: member.weapons.netState, a: member.abilities.netState,
        au: member.augments.netState, xp: member.progress?.netState ?? null,
      })),
      sc: members.map((member) => {
        const score = this.#scoreFor(member.owner);
        return [member.index, score.kills, score.deaths, Math.round(score.damage)];
      }),
      pz: this.#paused || this.#userPaused,
      pp: this.#userPaused ? 1 : 0,
      vh: this.#vehicle?.netState ?? null,
    };
    // Quem caiu assiste o primeiro aliado de pé (os inimigos enviados são os perto dele).
    const spectated = members.find((member) => member.player.health > 0)?.player ?? this.#player;
    for (const remote of this.#remotes) {
      const viewer = remote.player.health > 0 ? remote.player : spectated;
      this.#network?.sendState(remote.index, {
        ...shared,
        ep: remote.epoch,
        of: remote.augments.offerWire,
        en: this.#enemies?.netStateFor(viewer) ?? null,
      });
    }
  }

  // Conta uma morte cada vez que um operador cai (para o placar).
  #trackDeaths() {
    for (const member of this.#members) {
      const alive = member.player.health > 0;
      if ((this.#alive[member.owner] ?? true) && !alive) this.#scoreFor(member.owner).deaths += 1;
      this.#alive[member.owner] = alive;
    }
  }

  // Placar do Tab: um registro por operador, com nível, aprimoramentos e poções ativas.
  get scoreboard() {
    const players = this.#members.map((member) => {
      const score = this.#scoreFor(member.owner);
      const player = member.player;
      return {
        self: member === this.#host, index: member.index, label: playerLabel(member.index), color: playerColor(member.index),
        characterId: member.characterId, level: member.progress?.level ?? 1,
        alive: player.health > 0, health: player.health, maxHealth: player.maxHealth, choosing: player.choosing,
        kills: score.kills, deaths: score.deaths, damage: score.damage,
        augments: member.augments.summary, buffs: member.augments.buffs, rerolls: member.augments.rerolls,
      };
    });
    return {
      mapName: this.#map.name, wave: this.#enemies?.wave ?? 1, elapsed: this.#elapsedTime,
      level: this.#enemies?.level ?? 1, kills: this.#enemies?.kills ?? 0, players,
    };
  }

  #handleEnemyDefeated = (enemy) => {
    const members = this.#members;
    // Efeitos de abate (cura, explosão) são de quem acertou por último.
    const killer = this.#memberByOwner(enemy.lastHitBy);
    if (!enemy.summoned) this.#scoreFor(killer.owner).kills += 1;
    for (const member of members) member.abilities.onEnemyDefeated(enemy, this.#enemies);
    killer.augments.onKill(enemy, killer.player, this.#enemies);
    // Derrubar um chefe abre a escolha de arma de todos: evoluir a atual ou
    // trocar por uma das armas novas (a evolução continua). Não dá nível.
    if (enemy.type === "boss") {
      for (const member of members) member.augments.queueWeaponPick();
    }
  };

  // Sorteia as cartas de quem tem escolha pendente e conta o tempo de cada um;
  // quem não escolher a tempo recebe uma das cartas ao acaso. Devolve true só no
  // solo, enquanto você escolhe (a partida fica parada). No co-op ninguém espera:
  // quem está escolhendo fica parado e não leva dano.
  #updateAugmentChoice(deltaTime) {
    const solo = this.#remotes.length === 0;
    for (const member of this.#members) {
      const loadout = member.augments;
      if (!loadout.offer && loadout.pending > 0) loadout.rollOffer(member.progress?.level ?? 1);
      if (loadout.offer) loadout.tickOffer(deltaTime, member.player);
      member.player.choosing = !solo && Boolean(loadout.offer) && member.player.health > 0;
    }
    const local = this.#augments;
    if (local.offer) {
      this.#showLocalPicker();
      augmentPicker.setTimer(local.offerTime, AUGMENT_PICK_TIME);
    } else augmentPicker.close();
    augmentPicker.setWaiting(false);
    this.#paused = solo && Boolean(local.offer);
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
      allies: this.#remotes.map((remote) => ({
        player: remote.player, weapons: remote.weapons, abilities: remote.abilities, augments: remote.augments,
        label: playerLabel(remote.index), color: playerColor(remote.index), level: remote.progress.level,
      })),
      squad: this.#remotes.length > 0,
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
      ? new AbilitySystem({ onEnemyDefeated, loadout: this.#loadout })
      : new SpecialistAbilitySystem(operator.id, { onEnemyDefeated, loadout: this.#loadout });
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
      loadout: this.#abilities.loadout ?? null,
      mapId: this.#map.id,
      mapSizeId: this.#mapSize.id,
      experience: this.#enemies?.experienceSnapshot ?? null,
      augments: this.#augments.serialize(this.#player),
      score: this.#scoreFor("host"),
      player: this.#player,
      camera: this.#camera,
    });
  }

  #handlePageHide = () => this.#saveSession();
  #handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") this.#saveSession();
  };
}
