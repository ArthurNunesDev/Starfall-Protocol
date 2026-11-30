// Sons da partida. Lê o estado de cada quadro desenhado (o mesmo no anfitrião
// e no convidado) e toca o som do que mudou desde o quadro anterior: tiros,
// acertos, abates, XP, dano, escudo, waves, chefe, derrota e revive.
import { sfx } from "./sfx.js";
import { gameAudioState } from "./musicDirector.js";

let previous = null;
let lastFrame = 0;

function snapshot({ player, enemies, weapons, allies = [], waveInfo, experience, kills, augments, vehicle = null }) {
  return {
    operatorId: player?.operatorId,
    health: player?.health ?? 0,
    shield: player?.totalShield ?? 0,
    shots: weapons?.shotCount ?? 0,
    weapon: weapons?.weaponId ?? null,
    // Aliados (até 4 no co-op): tiros e vida de cada um, na ordem da lista.
    allyShots: allies.map((ally) => ally?.weapons?.shotCount ?? 0),
    allyOperators: allies.map((ally) => ally?.player?.operatorId ?? null),
    allyWeapons: allies.map((ally) => ally?.weapons?.weaponId ?? null),
    allyHealth: allies.map((ally) => ally?.player?.health ?? 0),
    hits: enemies?.hitCount ?? 0,
    kills: kills ?? 0,
    xp: experience?.current ?? 0,
    level: experience?.level ?? 0,
    wave: waveInfo?.wave ?? 0,
    phase: waveInfo?.phase ?? null,
    hordes: waveInfo?.hordes ?? 0,
    novas: augments?.novaCount ?? 0,
    potions: waveInfo?.potionsSpawned ?? 0,
    drinks: augments?.buffsCollected ?? 0,
    tankShots: vehicle?.shots ?? 0,
    tankLaunches: vehicle?.launches ?? 0,
    tankBlasts: vehicle?.blasts ?? 0,
    tankHits: vehicle?.hits ?? 0,
    tankEntries: vehicle?.entries ?? 0,
    tankDestroyed: vehicle?.destroyed ?? false,
    driving: player?.inVehicle === true,
    boss: Boolean(waveInfo?.boss) || Boolean(enemies?.targets?.some?.((enemy) => enemy.type === "boss")),
  };
}

export function observeGameFrame(frame) {
  gameAudioState.mapId = frame.map?.id ?? null;
  const now = performance.now();
  const current = snapshot(frame);
  gameAudioState.boss = current.boss;
  // Partida nova (ou volta depois de uma pausa longa): só registra o estado.
  const fresh = !previous || now - lastFrame > 1500 || current.kills < previous.kills || current.wave < previous.wave
    || current.level < previous.level || current.operatorId !== previous.operatorId;
  lastFrame = now;
  if (fresh) { previous = current; return; }
  const before = previous;
  previous = current;

  // Som do disparo: um timbre por arma (a arma pode mudar depois de um chefe).
  if (current.shots > before.shots) sfx.play(`shot-${current.weapon ?? current.operatorId}`, { pitch: 0.97 + Math.random() * 0.06 });
  // Tiros dos aliados mais baixos (e no máximo um por quadro, para não embolar).
  const allyShot = current.allyShots.findIndex((shots, index) => before.allyShots.length === current.allyShots.length && shots > (before.allyShots[index] ?? shots));
  if (allyShot >= 0 && current.allyOperators[allyShot]) sfx.play(`shot-${current.allyWeapons[allyShot] ?? current.allyOperators[allyShot]}`, { volume: 0.45 / Math.sqrt(current.allyShots.length), pitch: 0.95 + Math.random() * 0.06 });
  if (current.hits > before.hits) sfx.play("hit");
  if (current.kills > before.kills) {
    if (before.boss && !current.boss) sfx.play("bossKill");
    else sfx.play("kill", { pitch: 0.9 + Math.random() * 0.25 });
  }
  if (current.level > before.level) sfx.play("levelup");
  else if (current.xp > before.xp) sfx.play("xp", { pitch: 1 + Math.min(0.5, (current.xp % 10) * 0.04) });

  if (before.health > 0 && current.health <= 0) sfx.play("death");
  else if (current.health < before.health - 0.01) sfx.play("hurt");
  else if (current.shield < before.shield - 0.01) sfx.play(current.shield <= 0.01 ? "shieldBreak" : "shieldHit");
  if (before.health <= 0 && current.health > 0) sfx.play("revive");
  if (before.allyHealth.length === current.allyHealth.length && current.allyHealth.some((health, index) => health > 0 && before.allyHealth[index] <= 0)) sfx.play("revive", { volume: 0.7 });

  if (current.hordes > before.hordes) sfx.play("horde");
  if (current.novas > before.novas) sfx.play("supernova");
  if (current.potions > before.potions) sfx.play("potionSpawn");
  if (current.drinks > before.drinks) sfx.play("potion");

  // Bradley: mais alto para quem está dirigindo.
  const tank = current.driving ? 1 : 0.5;
  if (current.tankShots > before.tankShots) sfx.play("tankShot", { volume: tank, pitch: 0.95 + Math.random() * 0.1 });
  if (current.tankLaunches > before.tankLaunches) sfx.play("tow", { volume: tank });
  if (current.tankDestroyed && !before.tankDestroyed) sfx.play("tankBoom", { volume: 1.8, pitch: 0.6 });
  else if (current.tankBlasts > before.tankBlasts) sfx.play("tankBoom", { volume: tank });
  if (current.tankHits > before.tankHits && current.driving) sfx.play("tankHit");
  if (current.tankEntries > before.tankEntries) sfx.play("tankEnter", { volume: tank });

  if (current.phase !== before.phase || current.wave !== before.wave) {
    if (current.phase === "combat" && current.boss) sfx.play("bossAlarm");
    else if (current.phase === "intro" && current.wave > before.wave) sfx.play("waveStart");
    else if (current.phase === "break" && before.phase === "combat") sfx.play("waveClear");
  }
}
